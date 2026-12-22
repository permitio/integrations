"""Langflow component: asks the Permit PDP whether a user may do an action on a resource.

Langflow loads each component file on its own, so this file imports nothing from its neighbours.
"""

import os

from lfx.custom.custom_component.component import Component
from lfx.io import MessageTextInput, Output, SecretStrInput
from lfx.schema.message import Message
from permit import Permit

DEFAULT_PDP_URL = os.environ.get("PERMIT_PDP_URL", "http://localhost:7766")


class PermissionsCheckComponent(Component):
    """One `permit.check()`, with the answer on two outputs: Allowed and Denied.

    The output that matches the PDP's answer carries a sentence. The other one is empty, and the
    components that only it leads to do not run.
    """

    display_name = "Permissions Check"
    description = "Checks with the Permit PDP whether a user may do an action on a resource."
    icon = "check"
    name = "PermitPermissionsCheck"

    inputs = [  # noqa: RUF012 (Langflow reads these class attributes)
        MessageTextInput(
            name="user_key",
            display_name="User ID",
            required=True,
            info="The key of the user to check, for example the User ID output of JWT Validator.",
        ),
        MessageTextInput(
            name="action",
            display_name="Action",
            required=True,
            info="The action to check, for example search.",
        ),
        MessageTextInput(
            name="resource",
            display_name="Resource",
            required=True,
            info="A resource type (flight) or one instance of it (flight:fl-100).",
        ),
        MessageTextInput(
            name="tenant",
            display_name="Tenant",
            required=False,
            info="The tenant key. Empty: the default tenant.",
        ),
        MessageTextInput(
            name="pdp_url",
            display_name="PDP URL",
            required=True,
            value=DEFAULT_PDP_URL,
            info="URL of the Permit policy decision point (PDP).",
        ),
        SecretStrInput(
            name="api_key",
            display_name="API Key",
            required=True,
            value="PERMIT_API_KEY",
            info="The API key of the Permit environment the PDP is connected to.",
        ),
    ]
    outputs = [  # noqa: RUF012 (Langflow reads these class attributes)
        Output(display_name="Allowed", name="allowed", method="allowed_result", group_outputs=True),
        Output(display_name="Denied", name="denied", method="denied_result", group_outputs=True),
    ]

    _decision: bool | None = None

    def _pre_run_setup(self) -> None:
        self._decision = None
        # When a graph runs again, Langflow reuses the outputs of the last run. Clear them, so that
        # every run asks the PDP and stops a branch.
        self.reset_all_output_values()

    def _resource(self) -> dict[str, str]:
        resource_type, _, key = str(self.resource).strip().partition(":")
        resource = {"type": resource_type}
        if key:
            resource["key"] = key
        if self.tenant:
            resource["tenant"] = str(self.tenant).strip()
        return resource

    async def is_allowed(self) -> bool:
        """Ask the PDP once per run, and stop the branch of the output that does not apply."""
        if self._decision is None:
            permit = Permit(token=self.api_key, pdp=self.pdp_url)
            self._decision = await permit.check(
                str(self.user_key), str(self.action), self._resource()
            )
            self._stop_branch("denied" if self._decision else "allowed")
        return self._decision

    def _stop_branch(self, output_name: str) -> None:
        """Keep the components that only `output_name` leads to from running, as If-Else does.

        A component that the other output leads to as well still runs: an If-Else that takes both
        outputs, for example.
        """
        if self._vertex is None:  # Called outside a flow: there is no branch.
            return
        self.stop(output_name)
        # Langflow lifts a stop as soon as this component completes. The exclusion lasts until the
        # next check, and lets a component that joins both branches run without the stopped one.
        self.graph.exclude_branch_conditionally(self._id, output_name=output_name)

    async def allowed_result(self) -> Message:
        """`Permission granted for <user> to <action> on <resource>`, or empty when denied."""
        if await self.is_allowed():
            text = f"Permission granted for {self.user_key} to {self.action} on {self.resource}"
            self.status = text
            return Message(text=text)
        return Message(text="")

    async def denied_result(self) -> Message:
        """`Permission denied for <user> to <action> on <resource>`, or empty when allowed."""
        if not await self.is_allowed():
            text = f"Permission denied for {self.user_key} to {self.action} on {self.resource}"
            self.status = text
            return Message(text=text)
        return Message(text="")
