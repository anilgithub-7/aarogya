"""Request-scoped plumbing."""

import uuid

from .logging import request_id_var

HEADER = "HTTP_X_REQUEST_ID"


class RequestIDMiddleware:
    """
    Accepts an upstream `X-Request-ID` or mints one, exposes it on the request, binds
    it to the logging context, and echoes it back. Makes a report of "the queue froze
    at 10:42" traceable to exact log lines.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        rid = request.META.get(HEADER) or uuid.uuid4().hex[:12]
        request.request_id = rid
        token = request_id_var.set(rid)
        try:
            response = self.get_response(request)
        finally:
            request_id_var.reset(token)
        response["X-Request-ID"] = rid
        return response
