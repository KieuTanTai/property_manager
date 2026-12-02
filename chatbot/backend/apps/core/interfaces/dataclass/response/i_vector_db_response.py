import numpy as np
from dataclasses import dataclass, field
from datetime import datetime
from google.auth import default
from pathlib import Path
from typing import Any


@dataclass
class IVectorDBUpsertResponse:
    id: int
    create_at: datetime
    is_success: bool
    path: Path | None = field(default=None)
    sumarize_content: str = ""  # Optional field to store a summary of the content associated with the vector, if applicable
    message: str = ""  # Optional message field for additional info or error messages


@dataclass
class IVectorDBQueryResponse:
    id: int  # This is conversation_id (đè tem)
    distances: list[float]
    indices: list[np.int64]  # This can be used to retrieve the original content or metadata associated with the vector
    message: str = ""  # Optional message field for additional info or error messages


@dataclass
class IVectorDBDeleteResponse:
    id: int
    is_success: bool
    deleted_count: int = 0
    message: str = ""  # Optional message field for additional info or error messages


@dataclass
class IVectorDBLoadResponse:
    id: int
    is_success: bool
    index: Any = None  # Provider-specific index object or identifier, if applicable
    message: str = ""  # Optional message field for additional info or error messages
