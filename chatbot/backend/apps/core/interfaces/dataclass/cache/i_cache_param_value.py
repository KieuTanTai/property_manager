import faiss
import numpy as np
from dataclasses import dataclass
from typing import Any, List


@dataclass
class ICacheParamValue:
    index: np.int64
    # embedding: np.ndarray
    text_value: str
    document_id: str = ""  # optional, can be used to store the document_id of the chunk if needed


@dataclass
class ICacheParam:
    key: str  # conversation_id
    values: list[ICacheParamValue]  # stack of chunks on all files of conversation
    expire: int | None = None  # Expiration time in seconds, optional
