"""Serve the unpacked static preview on loopback. No packages required."""
import argparse
import functools
import http.server
import pathlib
import webbrowser


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-open", action="store_true")
    parser.add_argument("--platform", choices=("macos", "windows"),
                        help="Open a specific edition, independent of the host OS.")
    args = parser.parse_args()
    root = pathlib.Path(__file__).resolve().parent
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 8099), handler)
    except OSError:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        if args.platform:
            url += f"?platform={args.platform}"
        print(f"Desktop Snow: {url}\nCtrl+C to stop.", flush=True)
        if not args.no_open:
            webbrowser.open_new_tab(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
