import faiss
import numpy as np
from abc import ABC, abstractmethod
from pathlib import Path
from redis import Redis
from typing import Any, List

from backend.apps.core.interfaces.dataclass.cache.i_cache_param_value import ICacheParam


class ICacheService(ABC):
    """
    Interface for a singleton cache service.
    This interface defines the contract for a cache service that can be used to store and retrieve data across the application.
    I prefer using redis cache for its performance and scalability, but this interface allows for flexibility in the underlying cache implementation.
    """

    @abstractmethod
    def get(self, key: str, file_caller="") -> ICacheParam | None:
        """Retrieve a value from the cache by key.
            Automatic convert to origin type when get value from cache, for example if the value is a list of tuple, it will be converted back to list of tuple instead of string.
            This is done by using ast.literal_eval to safely evaluate the string representation of the value back to its original type.
            
            Args:
                key: The key to retrieve from the cache.
                file_caller: Optional string to indicate the caller file for logging purposes.
            Returns:
                The value associated with the key in the cache, or None if the key does not exist.
        """

        pass

    @abstractmethod
    def set(
            self,
            input: ICacheParam,
            file_caller: str = "",
    ) -> Path | None:
        """Store a value in the cache with the specified key.
        Args:
        key: The primary key to store the value under in the cache.
        input: An ICacheParam object containing the key, value, and optional expiration time for the cache entry.
        expire: The expiration time for the cached value.
        file_caller: Optional string to indicate the caller file for logging purposes.
        Returns:
        The path to the metadata file created for this cache entry, or None if no metadata file was created.
        """

        pass

    @abstractmethod
    def set_unpersisted(
            self,
            input: ICacheParam,
            file_caller: str = "",
    ) -> None:
        """Store a value in the cache with the specified key without persisting metadata.
        Args:
        key: The primary key to store the value under in the cache.
        input: An ICacheParam object containing the key, value, and optional expiration time for the cache entry.
        expire: The expiration time for the cached value.
        file_caller: Optional string to indicate the caller file for logging purposes.
        Returns:
        None
        """

        pass

    @abstractmethod
    def delete(self, key: str, file_caller: str = "") -> int:
        """Remove a value from the cache by key.
        Args:
            key: The key to remove from the cache.
            file_caller: Optional string to indicate the caller file for logging purposes.
        Returns:
            The number of keys that were removed from the cache (0 or 1)."""
        pass

    @abstractmethod
    def clear(self, file_caller: str = "") -> int:
        """Clear all entries from the cache.
        Args:
            file_caller: Optional string to indicate the caller file for logging purposes.
        Returns:
            The number of keys that were removed from the cache.
        """
        pass

    @abstractmethod
    def exists(self, key: str, file_caller: str = "") -> Any:
        """Check if a key exists in the cache.
        Args:
            key: The key to check for existence in the cache.
            file_caller: Optional string to indicate the caller file for logging purposes.
        Returns:
            Return value from cache if exists, otherwise None or False
        """
        pass

    @abstractmethod
    def load_from_file(self, key: str, file_caller: str = "") -> ICacheParam | None:
        """Load a cache entry from a metadata file and store it in the cache.
        This method reads the metadata file associated with the given key, retrieves the value, and stores it back in the cache. It is useful for restoring cache entries after a service restart or for loading pre-cached data.
        Args:
            key: The key of the cache entry to load from the metadata file.
            file_caller: Optional string to indicate the caller file for logging purposes.
        Returns:
            The ICacheParam object containing the key, value, and expiration time if the metadata file exists and is successfully loaded, or None if the metadata file does not exist or fails to load. 
        """
