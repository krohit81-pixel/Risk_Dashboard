"""Mailbox selection regression checks without mailbox, storage or model calls."""
import ast
from datetime import datetime, timedelta, timezone
import email
import email.utils
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

SOURCE = ast.parse((Path(__file__).resolve().parents[1] / 'api/cron-bloomberg.py').read_text())
PIPELINE = ast.Module(body=[node for node in SOURCE.body if isinstance(node, ast.FunctionDef)
                           and node.name == 'process_bloomberg_inbox'], type_ignores=[])


class NewsletterSelectionTests(unittest.TestCase):
    def test_read_mail_is_selected_recent_duplicate_skipped_and_old_mail_excluded(self):
        now = datetime.now(timezone.utc)
        def message(hours, mid):
            date = email.utils.format_datetime(now - timedelta(hours=hours))
            return f'Date: {date}\r\nMessage-ID: <{mid}>\r\nSubject: CNBC\r\n\r\nNews'.encode()
        mail = Mock()
        mail.search.return_value = ('OK', [b'1 2'])
        mail.fetch.side_effect = [('OK', [(b'1', message(2, 'recent'))]),
                                 ('OK', [(b'2', message(25, 'old'))])]
        redis = Mock()
        redis.get.return_value = 'already processed'
        log_run = Mock(return_value={})
        namespace = dict(os=os, datetime=datetime, timedelta=timedelta, timezone=timezone,
                         email=email, Redis=Mock(return_value=redis),
                         genai=SimpleNamespace(Client=Mock()),
                         imaplib=SimpleNamespace(IMAP4_SSL=Mock(return_value=mail)),
                         IMAP_HOST='test', INGEST_SENDERS=['sender@example.com'],
                         LOOKBACK_HOURS=24, _log_run=log_run)
        exec(compile(PIPELINE, 'api/cron-bloomberg.py', 'exec'), namespace)
        with patch.dict(os.environ, {'KV_REST_API_URL': 'test', 'KV_REST_API_TOKEN': 'test',
                                    'GEMINI_API_KEY': 'test', 'AOL_EMAIL': 'test',
                                    'AOL_APP_PASSWORD': 'test'}, clear=True):
            namespace['process_bloomberg_inbox']()
        criteria = mail.search.call_args.args[1]
        self.assertNotIn('UNSEEN', criteria)
        self.assertIn('FROM "sender@example.com"', criteria)
        self.assertIn('SINCE ', criteria)
        mail.select.assert_called_once_with('inbox')
        redis.get.assert_called_once_with('processed_msg:<recent>')
        namespace['genai'].Client.return_value.models.generate_content.assert_not_called()
        self.assertEqual(mail.fetch.call_count, 2)
        self.assertTrue(all(call.args[1] == '(BODY.PEEK[])' for call in mail.fetch.call_args_list))
        args = log_run.call_args.args
        self.assertEqual(args[1], 1)
        self.assertEqual(args[2], {'processed': 0, 'skipped': 1, 'failed': 0})


if __name__ == '__main__':
    unittest.main()
