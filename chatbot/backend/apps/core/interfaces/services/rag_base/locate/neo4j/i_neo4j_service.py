from abc import ABC, abstractmethod
from neo4j_graphrag.embeddings import Embedder
from neo4j_graphrag.generation.prompts import RagTemplate
from neo4j_graphrag.llm.base import LLMInterface
from neo4j_graphrag.retrievers import VectorCypherRetriever
from pathlib import Path

from backend.apps.core.enums.e_similarity_fn import ESimilarityFn
from backend.apps.core.interfaces.dataclass.locate.i_neo4j_search_request import INeo4jSearchRequest
from backend.apps.core.interfaces.dataclass.tasks.i_upload_response import IGraphRagParam


class INeo4jService(ABC):
    """
    This interface defines the contract for a Neo4j service that provides methods for interacting with a Neo4j graph database.
    It includes methods for creating vector indexes, executing a file to knowledge graph pipeline, creating graph
    retrievers, and performing search operations using retrieval-augmented generation (RAG) techniques.
    Implementations of this interface should provide concrete logic for each of these operations, allowing for flexibility
    When you wanna search results from Neo4j graph database based on a query, you can use the search method of this interface, which will utilize the provided LLM and retriever to generate a response based on the retrieved information from the graph database.
    first: run execute_file_to_kg_pipeline to process files and create the knowledge graph in Neo4j, then create a graph retriever using create_graph_retriever, and finally use the search method to perform queries against the graph database and generate responses using the LLM.
    second: create rag template using create_rag_template, then create a graph retriever using create_graph_retriever, and finally use the search method to perform queries against the graph database and generate responses using the LLM.
    third: create a retriever using create_graph_retriever, and then use the search method to perform queries against the graph database and generate responses using the LLM, without necessarily running the file to knowledge graph pipeline or creating a RAG template, depending on the use case and requirements of the application.
    after that: you can use the search method to perform queries against the graph database and generate responses using the LLM, leveraging the created retriever and RAG template as needed for the specific query and response generation process.
    """

    @abstractmethod
    # def get_simple_KG_pipeline(self, llm_model: LLMInterface, embedder: Embedder) -> SimpleKGPipeline:
    #     pass
    async def execute_file_to_kg_pipeline(
            self,
            retrieval_query: str,
            index_name: int,
            params: list[IGraphRagParam],
            llm_model: LLMInterface,
            embedder: Embedder,
            file_caller="",
    ) -> VectorCypherRetriever:
        """
        Executes the file to knowledge graph pipeline for the given file paths using the provided LLM model and embedder.
        This method automatically creates a graph retriever based on the provided template and embedder, and returns the retriever for use in subsequent search operations.
        :param params: List of graph RAG parameters
        :param retrieval_query: Query for retrieving relevant information
        :param index_name: Name of the vector index to use
        :param llm_model: LLM model to use for the pipeline
        :param embedder: Embedder to use for the pipeline
        :param file_caller: Optional string to identify the caller of this method for logging purposes
        :return: VectorCypherRetriever instance
        """

        pass

    @abstractmethod
    def get_vector_cypher_retriever(
            self,
            embedder: Embedder,
            index_name: int,
            file_caller="",
    ) -> VectorCypherRetriever:
        """
        Creates and returns a VectorCypherRetriever based on the provided embedder and index name.
        This method can be used to create a retriever for performing search operations against the Neo4j graph database, leveraging the specified vector index and embedding strategy.
        :param embedder: Embedder to use for creating the retriever
        :param index_name: Name of the vector index to use for retrieval
        :param file_caller: Optional string to identify the caller of this method for logging purposes
        :return: VectorCypherRetriever instance
        """
        pass

    @abstractmethod
    def create_vector_index(self, index_name: int, dimension: int, label: str = "Chunk",
                            embedding_property: str = "embedding",
                            similarity_fn: ESimilarityFn = ESimilarityFn.COSINE) -> int:
        """
        Creates a vector index in the Neo4j database with the specified parameters.
        :param index_name: Name of the index to create
        :param dimension: Dimension of the vectors to be indexed
        :param label: Node label to which the index will be applied (default is "Chunk")
        :param embedding_property: Name of the property that contains the vector embeddings (default is "embedding")
        :param similarity_fn: Similarity function to use for the index (default is "COSINE")
        :return: Name of the created index
        """
        pass

    @abstractmethod
    def wait_for_index_ready(self, index_name: int, timeout: int = 60, file_caller="") -> bool:
        """
        Waits for the specified vector index to be ready for use in the Neo4j database.
        This method can be used to ensure that the index has been fully created and is available for search operations before proceeding with any queries that rely on the index.
        :param index_name: Name of the index to wait for
        :param timeout: Maximum time to wait for the index to be ready (in seconds)
        :param file_caller: Optional string to identify the caller of this method for logging purposes
        :return: True if the index is ready within the timeout period, False otherwise
        """
        pass

    @abstractmethod
    def search(self, search_request: INeo4jSearchRequest, llm: LLMInterface, retriever: VectorCypherRetriever,
               template: RagTemplate, file_caller="") -> str:
        """
        Performs a search operation on the Neo4j database using the provided query, LLM, retriever, and template.
        :param search_request: The search request containing the query and parameters.
        :param llm: The LLM interface to use for generating responses based on the retrieved information.
        :param retriever: The graph retriever to use for retrieving relevant information from the Neo4j database.
        :param template: The RAG template to use for formatting the prompt for the LLM based on the retrieved information.
        :param file_caller: Optional string to identify the caller of this method for logging purposes.
        :return: A string response generated by the LLM based on the retrieved information and formatted using the provided template.
        """
        pass

    @abstractmethod
    def create_graph_retriever(self, template: str, embedder: Embedder, index_name: int,
                               file_caller="") -> VectorCypherRetriever:
        """
        Creates a graph retriever based on the provided RAG template, embedder, and index name.
        This method can be used to create a retriever that is configured to retrieve relevant information from the Neo4j database using the specified template and embedding strategy, allowing for flexible retrieval operations based on different templates and embedding configurations.
        :param template: The RAG template to use for formatting the prompt for the LLM based on the retrieved information.
        :param embedder: The embedder to use for creating the retriever.
        :param index_name: The name of the vector index to use for retrieval.
        :param file_caller: Optional string to identify the caller of this method for logging purposes.
        :return: A VectorCypherRetriever instance configured with the provided parameters.
        """
        pass
