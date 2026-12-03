import hashlib
import numpy as np
from typing import List


def sha256_embedded_content(content: np.ndarray) -> str:
    """Hash the embedded content using SHA-256."""
    hash_object = hashlib.sha256(memoryview(content))
    return hash_object.hexdigest()


def sha256_embedded_contents(contents: list[np.ndarray]) -> list[str]:
    """Hash multiple embedded contents using SHA-256."""
    return [sha256_embedded_content(content) for content in contents]


def sha256_text_content(content: str) -> str:
    """Hash the text content using SHA-256."""
    hash_object = hashlib.sha256(content.encode("utf-8"))
    return hash_object.hexdigest()


def hash_to_numpy_int64_by_str_content(content: str) -> np.int64:
    sha = hashlib.sha256(content.encode("utf-8")).hexdigest()

    # lấy 16 ký tự đầu (64-bit)
    return np.int64(int(sha[-6:], 16))
