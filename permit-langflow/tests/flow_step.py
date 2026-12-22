"""A component for the flow tests. Alone in its file: Langflow runs a component from its file."""

from lfx.custom.custom_component.component import Component
from lfx.io import HandleInput, MessageTextInput, Output
from lfx.schema.data import Data
from lfx.schema.dataframe import DataFrame
from lfx.schema.message import Message


class Step(Component):
    """Stands for what a flow puts around the check: an agent, an API call, a Chat Output."""

    display_name = "Step"
    name = "Step"
    inputs = [  # noqa: RUF012 (Langflow reads these class attributes)
        MessageTextInput(name="message", display_name="Message"),
        MessageTextInput(name="other", display_name="Other"),
        HandleInput(name="table", display_name="Table", input_types=["DataFrame", "Table"]),
    ]
    outputs = [  # noqa: RUF012 (Langflow reads these class attributes)
        Output(display_name="Result", name="result", method="run_step"),
        Output(display_name="Record", name="record", method="to_record"),
        Output(display_name="Records", name="records", method="to_records"),
    ]

    def run_step(self) -> Message:
        """What the step got, after its name: `action(Permission granted ...)`."""
        rows = list(self.table["text"]) if isinstance(self.table, DataFrame) else []
        inputs = [text for text in (str(self.message), str(self.other), *rows) if text]
        return Message(text=f"{self._id}({', '.join(inputs)})")

    def to_record(self) -> Data:
        """The same as one record, which a Loop collects."""
        return Data(text=self.run_step().text)

    def to_records(self) -> DataFrame:
        """One record for each comma-separated part of `message`, for a Loop to go over."""
        return DataFrame([{"text": part} for part in str(self.message).split(",")])
