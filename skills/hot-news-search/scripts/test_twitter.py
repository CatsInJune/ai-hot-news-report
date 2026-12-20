import io
import json
import os
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import fetch_news


class TwitterSearchTest(unittest.TestCase):
    def run_cli(self, env, response):
        output = io.StringIO()
        with patch.dict(os.environ, env, clear=True), patch("sys.stdout", output), \
                patch("sys.argv", ["fetch_news.py", "AI & ML", "--sources", "twitter"]), \
                patch("urllib.request.urlopen", side_effect=lambda *a, **kw: io.BytesIO(
                    json.dumps(response).encode())) as request:
            self.assertEqual(fetch_news.main(), 0)
        return json.loads(output.getvalue()), [c.args[0] for c in request.call_args_list]

    def test_keyword_search_and_deduplication(self):
        result, calls = self.run_cli({"BLIPBIRD_API_KEY": "new", "TWITTER_API_KEY": "old"}, {
            "tweets": [{"id": "42", "text": "News", "likeCount": 24}], "has_next_page": True,
        })
        self.assertEqual(result["count"], 1)
        self.assertEqual(len(calls), 2)
        for req, mode in zip(calls, ("Top", "Latest")):
            url = urlsplit(req.full_url)
            self.assertEqual(url.netloc, "api.blipbird.com")
            self.assertEqual(parse_qs(url.query), {
                "query": ['"AI & ML" -filter:replies -filter:retweets'], "queryType": [mode],
            })
            self.assertEqual(req.get_header("X-api-key"), "new")
            self.assertNotIn("X-api-key", req.headers)  # must not follow redirects

    def test_skip_and_legacy_alias(self):
        result, calls = self.run_cli({}, {})
        self.assertEqual(result["skipped"][0]["source"], "twitter")
        self.assertFalse(calls)
        _, calls = self.run_cli({"TWITTERAPI_IO_KEY": "old"}, {"tweets": []})
        self.assertEqual(urlsplit(calls[0].full_url).netloc, "api.twitterapi.io")
        self.assertEqual(calls[0].get_header("X-api-key"), "old")

    def test_api_error_is_reported_without_fallback(self):
        result, calls = self.run_cli({"BLIPBIRD_API_KEY": "new"}, {"status": "error"})
        self.assertEqual(result["errors"][0]["source"], "twitter")
        self.assertEqual(len(calls), 1)
