"""Permissions Check inside flows that Langflow's own graph engine runs, with the PDP mocked."""

import json
from collections.abc import Awaitable, Callable, Iterator
from unittest.mock import AsyncMock, patch

import pytest
from lfx.components.flow_controls.conditional_router import ConditionalRouterComponent
from lfx.components.flow_controls.loop import LoopComponent
from lfx.components.processing.converter import TypeConverterComponent
from lfx.custom.custom_component.component import Component
from lfx.graph import Graph
from permit import Permit, PermitConnectionError

from permit_langflow import (
    DataProtectionComponent,
    JWTValidatorComponent,
    PermissionsCheckComponent,
)
from tests.flow_step import Step

GRANTED = "Permission granted for user-001 to search on flight"
DENIED = "Permission denied for user-001 to search on flight"

Runner = Callable[[Graph], Awaitable[dict[str, str]]]


def results(graph: Graph) -> dict[str, str]:
    """The text of each Step that ran, by its id."""
    return {
        vertex.id: vertex.results["result"].text
        for vertex in graph.vertices
        if vertex.built and "result" in vertex.results
    }


async def step_by_step(graph: Graph) -> dict[str, str]:
    """Run one component at a time (`Graph.async_start`)."""
    async for _ in graph.async_start():
        pass
    return results(graph)


async def in_layers(graph: Graph) -> dict[str, str]:
    """Run the components that are ready together (`Graph.arun`)."""
    await graph.arun([{}])
    return results(graph)


@pytest.fixture(params=[step_by_step, in_layers])
def run(request: pytest.FixtureRequest) -> Runner:
    """Both ways lfx runs a graph. They schedule components, and lift stops, differently."""
    return request.param


@pytest.fixture
def pdp() -> Iterator[AsyncMock]:
    """The PDP's answer to `permit.check()`: allowed, unless a test changes it."""
    with patch.object(Permit, "check", AsyncMock(return_value=True)) as check:
        yield check


def checker() -> PermissionsCheckComponent:
    check = PermissionsCheckComponent(_id="check")
    check.set(
        user_key="user-001",
        action="search",
        resource="flight",
        pdp_url="http://pdp:7000",
        api_key="env-key",
    )
    return check


def step(name: str, **inputs: object) -> Step:
    component = Step(_id=name)
    component.set(**inputs)
    return component


def graph_of(*components: Component) -> Graph:
    """The graph of `components` and of everything that leads to them."""
    graph = Graph(flow_id="flow", flow_name="flow")
    for component in components:
        graph.add_component(component)
    graph.prepare()
    return graph


def direct_flow() -> Graph:
    """Each output leads straight to the step it is for."""
    check = checker()
    action = step("action", message=check.allowed_result)
    return graph_of(
        step("answer", message=action.run_step), step("refusal", message=check.denied_result)
    )


def if_else_flow() -> Graph:
    """The wiring of the docs and of the ai-langflow-tutorial example."""
    check = checker()
    router = ConditionalRouterComponent(_id="if_else")
    router.set(
        input_text=check.allowed_result,
        operator="contains",
        match_text="Permission granted",
        true_case_message=step("query", message="flights").run_step,
        false_case_message=check.denied_result,
    )
    return graph_of(
        step("answer", message=router.true_response), step("refusal", message=router.false_response)
    )


def as_saved(graph: Graph) -> Graph:
    """The graph Langflow builds from the flow's JSON, which holds the components' code."""
    flow = json.loads(json.dumps(graph.dump("flow", "flow")))
    return Graph.from_payload(flow["data"], flow_id="flow", flow_name="flow")


def as_built(graph: Graph) -> Graph:
    return graph


SOURCES = pytest.mark.parametrize("load", [as_built, as_saved])


@SOURCES
async def test_direct_wiring_runs_the_allowed_branch_alone(
    pdp: AsyncMock, run: Runner, load: Callable[[Graph], Graph]
) -> None:
    assert await run(load(direct_flow())) == {
        "action": f"action({GRANTED})",
        "answer": f"answer(action({GRANTED}))",
    }
    pdp.assert_awaited_once()


@SOURCES
async def test_direct_wiring_runs_the_denied_branch_alone(
    pdp: AsyncMock, run: Runner, load: Callable[[Graph], Graph]
) -> None:
    pdp.return_value = False

    assert await run(load(direct_flow())) == {"refusal": f"refusal({DENIED})"}
    pdp.assert_awaited_once()


@SOURCES
async def test_if_else_wiring_answers_an_allowed_user(
    pdp: AsyncMock, run: Runner, load: Callable[[Graph], Graph]
) -> None:
    assert await run(load(if_else_flow())) == {
        "query": "query(flights)",
        "answer": "answer(query(flights))",
    }
    pdp.assert_awaited_once()


@SOURCES
async def test_if_else_wiring_answers_a_denied_user(
    pdp: AsyncMock, run: Runner, load: Callable[[Graph], Graph]
) -> None:
    pdp.return_value = False

    assert await run(load(if_else_flow())) == {
        "query": "query(flights)",
        "refusal": f"refusal({DENIED})",
    }
    pdp.assert_awaited_once()


@pytest.mark.parametrize("build", [direct_flow, if_else_flow])
async def test_a_pdp_error_stops_the_flow(
    pdp: AsyncMock, run: Runner, build: Callable[[], Graph]
) -> None:
    pdp.side_effect = PermitConnectionError("PDP unreachable")
    graph = build()

    with pytest.raises(Exception, match="PDP unreachable"):
        await run(graph)

    assert not results(graph).keys() & {"action", "answer", "refusal"}


@pytest.mark.parametrize(
    ("allowed", "ran"), [(True, {"action": f"action({GRANTED})"}), (False, {})]
)
async def test_only_allowed_connected(
    pdp: AsyncMock, run: Runner, *, allowed: bool, ran: dict[str, str]
) -> None:
    pdp.return_value = allowed

    assert await run(graph_of(step("action", message=checker().allowed_result))) == ran


@pytest.mark.parametrize(
    ("allowed", "ran"), [(True, {}), (False, {"refusal": f"refusal({DENIED})"})]
)
async def test_only_denied_connected(
    pdp: AsyncMock, run: Runner, *, allowed: bool, ran: dict[str, str]
) -> None:
    pdp.return_value = allowed

    assert await run(graph_of(step("refusal", message=checker().denied_result))) == ran


async def test_an_if_else_without_denied_connected_does_not_run_for_a_denied_user(
    pdp: AsyncMock, run: Runner
) -> None:
    pdp.return_value = False
    router = ConditionalRouterComponent(_id="if_else")
    router.set(
        input_text=checker().allowed_result,
        operator="contains",
        match_text="Permission granted",
        false_case_message="No access",
    )
    graph = graph_of(
        step("answer", message=router.true_response), step("refusal", message=router.false_response)
    )

    assert await run(graph) == {}


async def test_a_step_that_also_waits_for_a_slower_input_stays_stopped(
    pdp: AsyncMock, run: Runner
) -> None:
    pdp.return_value = False
    check = checker()
    slow = step("slow", message=step("source", message="records").run_step)
    action = step("action", message=check.allowed_result, other=slow.run_step)

    ran = await run(graph_of(action, step("refusal", message=check.denied_result)))

    assert ran.keys() == {"source", "slow", "refusal"}


@pytest.mark.parametrize(
    ("allowed", "branch", "text"), [(True, "action", GRANTED), (False, "refusal", DENIED)]
)
async def test_a_step_that_joins_both_branches_runs_after_the_one_that_applies(
    pdp: AsyncMock, run: Runner, *, allowed: bool, branch: str, text: str
) -> None:
    pdp.return_value = allowed
    check = checker()
    action = step("action", message=check.allowed_result)
    refusal = step("refusal", message=check.denied_result)

    ran = await run(graph_of(step("end", message=action.run_step, other=refusal.run_step)))

    assert ran == {branch: f"{branch}({text})", "end": f"end({branch}({text}))"}


@pytest.mark.parametrize(("allowed", "text"), [(True, GRANTED), (False, DENIED)])
async def test_a_step_connected_to_both_outputs_runs(
    pdp: AsyncMock, run: Runner, *, allowed: bool, text: str
) -> None:
    pdp.return_value = allowed
    check = checker()
    end = step("end", message=check.allowed_result, other=check.denied_result)

    assert await run(graph_of(end)) == {"end": f"end({text})"}


async def test_a_graph_that_runs_again_asks_again(pdp: AsyncMock, run: Runner) -> None:
    graph = direct_flow()
    ran = []
    for allowed in (True, False, True):
        pdp.return_value = allowed
        for vertex in graph.vertices:
            vertex.built = False
        ran.append((await run(graph)).keys())

    assert ran == [{"action", "answer"}, {"refusal"}, {"action", "answer"}]


async def test_each_item_of_a_loop_takes_its_own_branch(pdp: AsyncMock, run: Runner) -> None:
    pdp.side_effect = lambda user, _action, _resource: user != "user-002"
    loop = LoopComponent(_id="loop")
    loop.set(data=step("users", message="user-001,user-002,user-003").to_records)
    item = TypeConverterComponent(_id="item")
    item.set(input_data=loop.item_output)
    check = checker()
    check.set(user_key=item.convert_to_message)
    action = step("action", message=check.allowed_result)
    refusal = step("refusal", message=check.denied_result)
    end = step("end", message=action.run_step, other=refusal.run_step)
    loop.set(item=end.to_record)

    ran = await run(graph_of(loop, step("summary", table=loop.done_output)))

    assert ran["summary"] == (
        "summary(end(action(Permission granted for user-001 to search on flight)), "
        "end(refusal(Permission denied for user-002 to search on flight)), "
        "end(action(Permission granted for user-003 to search on flight)))"
    )
    assert pdp.await_count == 3


@pytest.mark.parametrize("allowed", [True, False])
async def test_as_agent_tools_each_output_answers_for_itself(
    pdp: AsyncMock, *, allowed: bool
) -> None:
    pdp.return_value = allowed
    arguments = {"user_key": "user-001", "action": "search", "resource": "flight", "tenant": ""}
    connection = {"pdp_url": "http://pdp:7000", "api_key": "env-key"}

    tools = await checker().to_toolkit()

    answers = {tool.name: await tool.ainvoke(arguments | connection) for tool in tools}
    assert answers == {
        "allowed_result": GRANTED if allowed else "",
        "denied_result": "" if allowed else DENIED,
    }


async def test_an_invalid_token_stops_the_flow_before_the_check(
    pdp: AsyncMock, run: Runner, unused_url: str
) -> None:
    validator = JWTValidatorComponent(_id="validator")
    validator.set(jwt_token="not-a-jwt", jwks_url=unused_url)
    check = checker()
    check.set(user_key=validator.validate_auth)
    graph = graph_of(step("action", message=check.allowed_result))

    with pytest.raises(Exception, match="JWT validation failed"):
        await run(graph)

    pdp.assert_not_awaited()
    assert results(graph) == {}


async def test_a_denied_user_with_no_allowed_ids_still_gets_the_refusal(
    pdp: AsyncMock, run: Runner
) -> None:
    """The docs' Flight Booking flow: Data Protection leads to the If-Else that refuses."""
    pdp.return_value = False
    protection = DataProtectionComponent(_id="protection")
    protection.set(
        user_key="user-001",
        action="create",
        resource_type="booking",
        filter_ids=["b-1"],
        pdp_url="http://pdp:7000",
        api_key="env-key",
    )
    check = checker()
    router = ConditionalRouterComponent(_id="if_else")
    router.set(
        input_text=check.allowed_result,
        operator="contains",
        match_text="Permission granted",
        true_case_message=step("query", message=protection.validate_auth).run_step,
        false_case_message=check.denied_result,
    )
    graph = graph_of(
        step("answer", message=router.true_response), step("refusal", message=router.false_response)
    )

    with patch.object(Permit, "bulk_check", AsyncMock(return_value=[False])):
        ran = await run(graph)

    assert ran == {"query": "query(no allowed IDs)", "refusal": f"refusal({DENIED})"}
