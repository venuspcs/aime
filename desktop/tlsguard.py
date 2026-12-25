"""3.3.0 TLS hardening: block HTTPS -> HTTP downgrade redirects and non-HTTP(S) schemes in urllib."""
import os
import ssl
import urllib.error
import urllib.parse
import urllib.request

_LOOPBACK_HOSTS = {'127.0.0.1', 'localhost', '::1'}


def _build_ssl_context():
    ctx = ssl.create_default_context()
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ca_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cacert.pem')
    if os.path.isfile(ca_file):
        try:
            ctx.load_verify_locations(cafile=ca_file)
        except OSError:
            pass
    return ctx


class NoDowngradeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Refuses any redirect from https:// to http:// or to non-http(s) schemes."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        old_scheme = (urllib.parse.urlparse(req.full_url).scheme or '').lower()
        target = urllib.parse.urljoin(req.full_url, newurl)
        new_scheme = (urllib.parse.urlparse(target).scheme or '').lower()
        if new_scheme not in ('http', 'https'):
            raise urllib.error.URLError(f'Refused redirect to disallowed scheme: {new_scheme or "unknown"}')
        if old_scheme == 'https' and new_scheme != 'https':
            raise urllib.error.URLError('Refused HTTPS to HTTP downgrade redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_SAFE_OPENER = urllib.request.build_opener(
    NoDowngradeRedirectHandler(),
    urllib.request.HTTPSHandler(context=_build_ssl_context()),
)


def validate_url(url, require_https=False):
    parsed = urllib.parse.urlparse(str(url or ''))
    scheme = (parsed.scheme or '').lower()
    host = (parsed.hostname or '').lower()
    if scheme not in ('http', 'https'):
        raise urllib.error.URLError(f'Refused unsupported URL scheme: {scheme or "unknown"}')
    if require_https and scheme != 'https' and host not in _LOOPBACK_HOSTS:
        raise urllib.error.URLError(f'Refused non-HTTPS URL for remote host: {host}')
    return parsed


def safe_urlopen(req_or_url, timeout=20, require_https=False):
    url = req_or_url.full_url if isinstance(req_or_url, urllib.request.Request) else str(req_or_url)
    validate_url(url, require_https=require_https)
    return _SAFE_OPENER.open(req_or_url, timeout=timeout)
