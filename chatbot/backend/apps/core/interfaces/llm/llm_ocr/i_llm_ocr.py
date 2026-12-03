from abc import ABC, abstractmethod
from mistralai.client.models import OCRResponse
from pathlib import Path

from backend.apps.core.interfaces.services.rag_base.storage.i_create_file_response import (
    ICreateFileResponse,
)


class ILLMOCR(ABC):
    """
    Abstract interface for OCR (Optical Character Recognition) services.
    Defines method for extracting text from images.
    """

    @abstractmethod
    def process_ocr(
            self, uploaded_pdf: ICreateFileResponse, call_by: str = ""
    ) -> OCRResponse:
        """Process OCR on the uploaded PDF file and return extracted text."""
        pass
