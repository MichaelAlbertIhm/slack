"""One short-lived decoder per binary file. No original paths or credentials in arguments."""
import io
import os
import sys


def limit_memory():
    limit = 384 * 1024 * 1024
    if os.name != 'nt':
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
        return
    import ctypes as ct
    from ctypes import wintypes as w
    # JOBOBJECT_EXTENDED_LIMIT_INFORMATION, process memory cap.
    class Basic(ct.Structure):
        _fields_ = [('user', ct.c_int64), ('job', ct.c_int64), ('flags', w.DWORD),
                    ('low', ct.c_size_t), ('high', ct.c_size_t), ('active', w.DWORD),
                    ('affinity', ct.c_size_t), ('priority', w.DWORD), ('schedule', w.DWORD)]

    class Limits(ct.Structure):
        _fields_ = [('basic', Basic), ('io', ct.c_uint64 * 6),
                    ('process', ct.c_size_t), ('other', ct.c_size_t * 3)]

    kernel = ct.WinDLL('kernel32', use_last_error=True)
    kernel.CreateJobObjectW.restype = w.HANDLE
    job = w.HANDLE(kernel.CreateJobObjectW(None, None))
    caps = Limits()
    caps.basic.flags = 0x100
    caps.process = limit
    if not (job and kernel.SetInformationJobObject(job, 9, ct.byref(caps), ct.sizeof(caps))
            and kernel.AssignProcessToJobObject(job, w.HANDLE(-1))):
        raise OSError('Could not set decoder limits')


def decode(kind, data):
    if kind == 'pdf':
        from pypdf import PdfReader
        doc = PdfReader(io.BytesIO(data), strict=True)
        if doc.is_encrypted or not 1 <= len(doc.pages) <= 20:
            return 2
        pages = []
        for page in doc.pages:
            text = page.extract_text().strip()
            if not text:
                return 3
            pages.append(text)
            if sum(map(len, pages)) + len(pages) - 1 > 12000:
                return 4
        sys.stdout.buffer.write('\n'.join(pages).encode('utf8'))
    else:
        from PIL import Image, ImageOps
        with Image.open(io.BytesIO(data), formats=[kind]) as source:
            if source.width * source.height > 16_000_000 or getattr(source, 'n_frames', 1) != 1:
                return 5
            image = ImageOps.exif_transpose(source)
            # Re-encode only pixels, never relay EXIF, annotations, or trailing data.
            pixels = image.convert('RGBA' if kind != 'JPEG' else 'RGB')
            pixels.info.clear()
            out = io.BytesIO()
            pixels.save(out, format=kind, quality=90)
            if out.tell() > 2 * 1024 * 1024:
                return 5
            sys.stdout.buffer.write(out.getvalue())
    return 0


if __name__ == '__main__':
    try:
        limit_memory()
        sys.exit(decode(sys.argv[1], sys.stdin.buffer.read(2 * 1024 * 1024)))
    except ImportError:
        sys.exit(6)
    except Exception:
        sys.exit(1)
