"""
Vector store interface module.
Abstract interface for vector storage operations.
"""

import numpy as np
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

from backend.apps.core.interfaces.dataclass.response.i_vector_db_response import IVectorDBDeleteResponse, \
    IVectorDBLoadResponse, IVectorDBQueryResponse, IVectorDBUpsertResponse
from backend.apps.core.interfaces.services.rag_base.locate.i_vector_db_service import IVectorDBService


class IVectorStoreService(IVectorDBService, ABC):
    """
    Abstract interface for vector storage operations.
    Provider-agnostic interface for vector databases (Faiss, etc.).
    """

    @abstractmethod
    def create_index(
            self,
            np_vectors: np.ndarray,
            ids: np.ndarray = np.array([], dtype=np.int64),
            file_caller: str = "",
    ) -> Any:
        """
        Create vector index with specified dimension.
        if ids not dtype int64 or empty, it will create IndexFlatL2, else it will create IndexIDMap with provided ids.
        ids will automatically convert to int64 type if provided but not in int64 type, and it will log a warning message.
        Args:
            dimension: Dimensionality of the vectors to be indexed
            np_vectors: Optional initial vectors to add to the index
            file_caller: Identifier for the calling file
        Returns:
            Provider-specific index object or identifier
            Or Raise exception if index creation fails
        Raises:
            ValueError if dimension is not positive or if index creation fails
            ValueError if ids are provided but not in int64 dtype
        """
        pass

    @abstractmethod
    def upsert(
            self,
            index: Any,
            conversation_id: int,
            file_caller: str = ""
    ) -> IVectorDBUpsertResponse:
        """
        Insert or update vector in store.
        Requires provider-specific index object or identifier to perform upsert operation, and conversation_id for metadata and cache management.
        Args:
            index: Provider-specific index object or identifier
            conversation_id: Unique identifier for vector (create by plus document_id type string split by `_`: exp: 1234_5678_9012 where 1234 is document_id of file 1, 5678 is document_id of file 2,
                9012 is document_id of file 3, this is for example when we want to upsert vector of multiple files into same index, so we can use this conversation_id to manage metadata and cache for this vector)
            dimension: Dimensionality of the vector
            np_vectors: Array of vector embeddings (list of floats)
            file_caller: Identifier for the calling file

        Returns:
            IVectorDBUpsertResponse with success status and additional info
            Or Raise exception if upsert fails
        """
        pass

    @abstractmethod
    def search(self, index: Any, conversation_id: int, query_vector: np.ndarray, limit=5,
               allow_ids: set | None = None, chunk_file_map: dict | None = None,
               file_caller: str = "") -> IVectorDBQueryResponse:
        """
        Perform similarity search.

        Args:
            index: Provider-specific index object or identifier
            conversation_id: Unique identifier use like name of faiss file (id for searching datablocks on cache)
            query_vector: Query embedding vector
            limit: Maximum number of results
            allow_ids: Optional set of allowed vector IDs
            chunk_file_map: Optional dictionary mapping chunks to files
            file_caller: Identifier for the calling file

        Returns:
            IVectorDBQueryResponse with search results and additional info
            Or Raise exception if search fails
        """
        pass

    @abstractmethod
    def delete(self, conversation_id: int, file_caller: str = "") -> IVectorDBDeleteResponse:
        """
        Delete vector from store.

        Args:
            conversation_id: Vector identifier
            file_caller: Identifier for the calling file

        Returns:
            IVectorDBDeleteResponse with success status and additional info
        """
        pass

    # @abstractmethod
    # def is_existed_in_metadata(self, conversation_id: int) -> Path | None:
    #     """
    #     Check if conversation_id exists in metadata.

    #     Args:
    #         conversation_id: Vector identifier to check.
    #     Returns:
    #         Path to metadata file if exists, otherwise None.
    #     """
    #     pass

    @abstractmethod
    def load(self, conversation_id: int, file_caller: str = "") -> IVectorDBLoadResponse:
        """
        Load vector into store and cache.

        Args:
            conversation_id: Unique identifier for vector
            file_caller: Identifier for the calling file

        Returns:
            IVectorDBLoadResponse with success status and additional info
            Or Raise exception if load fails
        """
        pass
