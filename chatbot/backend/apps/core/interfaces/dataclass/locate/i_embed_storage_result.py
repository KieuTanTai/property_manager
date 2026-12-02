from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class IEmbeddingStorageResult:
    embedding_path: Path
    metadata_path: Path
    vector_count: int
    dimension: int
