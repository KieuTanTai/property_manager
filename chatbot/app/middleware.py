from __future__ import annotations

from ipaddress import ip_address, ip_network
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import DisallowedHost
from django.http import JsonResponse
from django.http.request import validate_host


class AllowedHostMiddleware:
    """Allow configured domains and private ECS target IPs from inside the VPC."""

    def __init__(self, get_response):
        self.get_response = get_response
        self.allowed_hosts = settings.APP_ALLOWED_HOSTS
        self.private_networks = tuple(
            ip_network(network) for network in settings.ALLOWED_PRIVATE_HOST_NETWORKS
        )

    def __call__(self, request):
        # ALB health checks use the target's dynamic private IP as Host. This endpoint
        # is host independent, so answer before Django's normal host validation runs.
        if request.method == "GET" and request.path_info in {"/api/health", "/health"}:
            return JsonResponse({"status": "ok"})

        raw_host = request.META.get("HTTP_HOST", "")
        try:
            hostname = urlsplit(f"//{raw_host}").hostname
        except ValueError:
            hostname = None
        if not hostname:
            raise DisallowedHost("Invalid or missing HTTP_HOST header.")

        if not validate_host(hostname, self.allowed_hosts):
            if not self._is_private_vpc_request(hostname, request):
                raise DisallowedHost(f"Invalid HTTP_HOST header: {raw_host!r}.")

        return self.get_response(request)

    def _is_private_vpc_request(self, hostname, request):
        try:
            host_ip = ip_address(hostname)
            remote_ip = ip_address(request.META.get("REMOTE_ADDR", ""))
        except ValueError:
            return False

        return any(
            host_ip in network and remote_ip in network
            for network in self.private_networks
            if host_ip.version == network.version and remote_ip.version == network.version
        )
