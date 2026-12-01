import json
import os
import smtplib
import urllib.request
from email.message import EmailMessage
from pathlib import Path
from dotenv import load_dotenv

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(_ENV_PATH)


def _post_json(url: str, payload: dict) -> bytes:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def _send_via_gmail_script(script_url: str, to_email: str, subject: str, html: str) -> None:
    """Google Apps Script web app that sends from the owner's real Gmail (best inbox delivery)."""
    body = _post_json(script_url, {
        "secret": os.getenv("EMAIL_SCRIPT_SECRET", ""),
        "to": to_email,
        "subject": subject,
        "html": html,
    })
    try:
        result = json.loads(body)
    except ValueError:
        raise RuntimeError(f"Email script returned an unexpected reply: {body[:200]!r}")
    if not result.get("ok"):
        raise RuntimeError(f"Email script refused the request: {result.get('error')}")


def _send_via_smtp(to_email: str, subject: str, html: str) -> None:
    """Sends HTML email via standard SMTP if SMTP_HOST is configured in backend/.env."""
    host = os.getenv("SMTP_HOST", "").strip()
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASSWORD", "").strip()
    sender = os.getenv("SMTP_FROM", user or "noreply@voiceiq.edu").strip()

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content("Please view this message in an HTML-capable email client.")
    msg.add_alternative(html, subtype="html")

    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=20) as server:
            if user and password:
                server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=20) as server:
            server.ehlo()
            server.starttls()
            if user and password:
                server.login(user, password)
            server.send_message(msg)


def has_email_delivery_configured() -> bool:
    load_dotenv(_ENV_PATH)
    return bool(os.getenv("EMAIL_SCRIPT_URL", "").strip() or os.getenv("SMTP_HOST", "").strip())


def send_email(to_email: str, subject: str, html: str) -> str:
    """
    Delivers email via EMAIL_SCRIPT_URL (Gmail Apps Script relay) or SMTP_HOST.
    When neither is configured in backend/.env, logs the email clearly to the server
    console and returns "dev_console" instead of failing or blocking signup/verification.
    """
    load_dotenv(_ENV_PATH)
    script_url = os.getenv("EMAIL_SCRIPT_URL", "").strip()
    if script_url:
        _send_via_gmail_script(script_url, to_email, subject, html)
        return "email_relay"

    smtp_host = os.getenv("SMTP_HOST", "").strip()
    if smtp_host:
        _send_via_smtp(to_email, subject, html)
        return "smtp"

    print(f"[Email Dev Console] To={to_email} | Subject={subject}\n{html}")
    return "dev_console"
