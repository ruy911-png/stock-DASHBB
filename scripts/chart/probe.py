"""One synthetic chart per invocation. Never send repository or user files."""
import base64
import io
import json
import secrets
import subprocess
import tempfile
import time

from PIL import Image, ImageDraw, ImageFont


def make_chart(direction, label):
    image = Image.new('RGB', (800, 480), 'white')
    draw = ImageDraw.Draw(image)
    draw.text((32, 12), label, fill='#172341', font=ImageFont.truetype('DejaVuSans.ttf', 48))
    for y in range(90, 460, 60):
        draw.line((30, y, 770, y), fill='#dde5ef')
    for i in range(18):
        x = 60 + i * 40
        y = 120 + 17 * (i if direction == 'down' else 17-i) + (i % 3)*6
        color = '#1772ce' if (direction == 'down') != (i % 4 == 1) else '#eb4351'
        draw.line((x, y-27, x, y+27), fill=color, width=3)
        draw.rectangle((x-11, y-15, x+11, y+15), fill=color)
    out = io.BytesIO()
    image.save(out, format='PNG')
    return out.getvalue()


def verify(reply, direction, label):
    try:
        return json.loads(reply) == {'direction': direction, 'label': label}
    except (ValueError, TypeError):
        return False


def run():
    direction = secrets.choice(['up', 'down'])
    label = str(10000 + secrets.randbelow(90000))
    data = base64.b64encode(make_chart(direction, label)).decode()
    content = [
        {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': data}},
        {'type': 'text', 'text': 'Read the five digits and overall price direction from left to right. '
         'Return only JSON with keys "direction" ("up" or "down") and "label" (digit string).'},
    ]
    request = {'type': 'user', 'message': {'role': 'user', 'content': content}}
    start = time.monotonic()
    with tempfile.TemporaryDirectory() as cwd:
        proc = subprocess.run(
            ['claude', '-p', '--input-format', 'stream-json', '--output-format', 'stream-json',
             '--verbose', '--tools', '', '--max-turns', '1', '--no-session-persistence'],
            cwd=cwd, input=json.dumps(request)+'\n', text=True, capture_output=True, timeout=120)
    for line in proc.stdout.splitlines():
        event = json.loads(line)
        if event.get('type') == 'result':
            usage = event.get('usage') or {}
            print('seconds', round(time.monotonic()-start, 1), 'input', usage.get('input_tokens'),
                  'output', usage.get('output_tokens'))
            if not proc.returncode and not event.get('is_error'):
                if verify(event.get('result'), direction, label):
                    print('PASS: label and direction matched')
                    return
                raise SystemExit('Chart verdict mismatch or malformed response')
    raise SystemExit('Claude execution failed. Check OAuth, CLI and usage limits.')


if __name__ == '__main__':
    run()
