import hmac
import os

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from backend.apps.consultation.instance import premise_consultation


class PremiseCacheInvalidationView(APIView):
    authentication_classes = []
    permission_classes = []

    def post(self, request):
        configured_key = os.getenv("INTERNAL_GATEWAY_API_KEY", "").strip()
        provided_key = request.headers.get("X-Internal-Api-Key", "").strip()
        if not configured_key or not hmac.compare_digest(configured_key, provided_key):
            return Response(
                {"code": "INVALID_INTERNAL_API_KEY", "error": "Internal API key is invalid."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        premise_ids = request.data.get("premiseIds")
        if not isinstance(premise_ids, list) or any(not isinstance(value, str) for value in premise_ids):
            return Response(
                {"code": "INVALID_PREMISE_IDS", "error": "premiseIds must be a list of UUID strings."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        premise_consultation.remove_premises_from_cache(premise_ids)
        return Response(status=status.HTTP_204_NO_CONTENT)
