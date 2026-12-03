import json
import jwt
import logging
import os
import ssl
from rest_framework import status
from rest_framework.response import Response
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

logger = logging.getLogger(__name__)


def authenticated_account_id(request):
    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer "):
        return None, Response({"code": "AUTHENTICATION_REQUIRED", "error": "Vui lòng đăng nhập để sử dụng tư vấn."},
                              status=status.HTTP_401_UNAUTHORIZED)

    token = authorization[7:].strip()
    signing_key = os.getenv("INTERNAL_GATEWAY_API_KEY", "").strip()
    authorize_url = os.getenv("IDENTITY_INTERNAL_AUTHORIZATION_URL", "").strip()
    if not signing_key or not authorize_url:
        logger.error(
            "Chatbot Identity authorization is not configured (gateway_key=%s, authorize_url=%s).",
            "set" if signing_key else "missing",
            "set" if authorize_url else "missing",
        )
        return None, Response({"code": "AUTHENTICATION_UNAVAILABLE", "error": "Dịch vụ xác thực chưa được cấu hình."},
                              status=status.HTTP_503_SERVICE_UNAVAILABLE)

    try:
        request_to_identity = Request(
            authorize_url,
            data=json.dumps({"accessToken": token}).encode("utf-8"),
            headers={"Content-Type": "application/json", "X-Internal-Gateway-Key": signing_key},
            method="POST",
        )
        tls_context = ssl.create_default_context()
        if os.getenv("IDENTITY_TLS_SKIP_VERIFY", "0").strip() == "1":
            # The local Identity dev certificate is self-signed and issued for localhost.
            # Keep this explicit opt-in scoped to the local Docker Compose environment.
            tls_context.check_hostname = False
            tls_context.verify_mode = ssl.CERT_NONE
        with urlopen(request_to_identity, timeout=4, context=tls_context) as response:
            if response.status != 204:
                logger.error("Identity authorization returned unexpected HTTP status %s.", response.status)
                return None, Response(
                    {"code": "AUTHENTICATION_UNAVAILABLE", "error": "Dịch vụ xác thực không phản hồi đúng."},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except HTTPError as exc:
        if exc.code in (401, 403):
            return None, Response(
                {"code": "INVALID_ACCESS_TOKEN", "error": "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."},
                status=status.HTTP_401_UNAUTHORIZED)
        logger.error("Identity authorization endpoint returned HTTP status %s.", exc.code)
        return None, Response({"code": "AUTHENTICATION_UNAVAILABLE", "error": "Không thể xác thực phiên đăng nhập."},
                              status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except URLError as exc:
        logger.error("Could not reach Identity authorization endpoint (%s).", type(exc.reason).__name__)
        return None, Response({"code": "AUTHENTICATION_UNAVAILABLE", "error": "Không thể kết nối dịch vụ xác thực."},
                              status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except (TimeoutError, ValueError) as exc:
        logger.error("Identity authorization request failed (%s).", type(exc).__name__)
        return None, Response({"code": "AUTHENTICATION_UNAVAILABLE", "error": "Không thể xác thực phiên đăng nhập."},
                              status=status.HTTP_503_SERVICE_UNAVAILABLE)

    try:
        claims = jwt.decode(token, options={"verify_signature": False, "verify_exp": False})
        account_id = str(claims.get("sub", ""))
        if not account_id or len(account_id) > 36:
            raise ValueError("Invalid account subject")
        return account_id, None
    except (jwt.InvalidTokenError, ValueError, TypeError):
        return None, Response({"code": "INVALID_ACCESS_TOKEN", "error": "Phiên đăng nhập không hợp lệ."},
                              status=status.HTTP_401_UNAUTHORIZED)
