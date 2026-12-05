#!/usr/bin/env python3
"""Build Lucid Studio from this source tree.

    python3 scripts/build.py web                      -> dist/web            (static site)
    python3 scripts/build.py pages                    -> dist/pages          (static site for hosts without header control, e.g. GitHub Pages)
    python3 scripts/build.py desktop -p linux-x64     -> dist/Lucid-Studio-<version>-Linux-x64.zip
    python3 scripts/build.py desktop                  -> every desktop platform
    python3 scripts/build.py app                      -> dist/app            (Electron app folder only)
    python3 scripts/build.py source                   -> dist/Lucid-Studio-<version>-Source.zip
    python3 scripts/build.py all                      -> everything above plus SHA256SUMS.txt

Needs Python 3.11+. Desktop builds download pinned, checksum-verified runtimes into the cache folder
(.cache by default): Electron, FFmpeg and, for macOS, the rcodesign signing tool (runs on Linux x64).
The Windows icon step is optional and uses `npx resedit-cli` when Node.js is present.
Nothing here is specific to one computer: a fresh checkout plus network access is enough.
"""
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import os
import plistlib
import shutil
import stat
import subprocess
import sys
import tarfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / 'desktop/package.json').read_text())['version']
REPOSITORY = 'https://github.com/WingedhussarYG/Hyeonjin-Jeong'
RELEASE_TAG = 'lucid-studio-' + VERSION
ELECTRON = '44.9.3'
FFMPEG_TAG = 'autobuild-2026-11-30-12-45'
FFMPEG_BUILD = 'ffmpeg-n8.1.3-1018-g945159fc5b'

# Every downloaded build input: file name in the cache -> (url, sha256).
_E = f'https://github.com/electron/electron/releases/download/v{ELECTRON}/'
_F = f'https://github.com/BtbN/FFmpeg-Builds/releases/download/{FFMPEG_TAG}/'
_M = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/'
INPUTS = {
    f'electron-v{ELECTRON}-win32-x64.zip': (_E, '41a1ffa0541cb0f2c9b9fe920dd2cef1793ad0ea2ada1a9582958880f4d1b23c'),
    f'electron-v{ELECTRON}-darwin-arm64.zip': (_E, '4af51382278d00291dfcda265eddd9bab6e98cebb09f46aadc8438bf606de162'),
    f'electron-v{ELECTRON}-darwin-x64.zip': (_E, '451363b59bb7d2c1c9e0c4baa99106004eaabe724aa21a0c6b4c87469293531a'),
    f'electron-v{ELECTRON}-linux-x64.zip': (_E, '6e7fd2d450d442507b846ace4ae6e2bd17e1b1653e86a033b5231abfc23e6df4'),
    f'electron-v{ELECTRON}-linux-arm64.zip': (_E, '8e70d53d920d84db869023280e5a1fbda82ecc58fea4443748e58309a3c80238'),
    f'{FFMPEG_BUILD}-win64-lgpl-shared-8.1.zip': (_F, 'ee25bbe9f737686b2184ff119cada3f3db3371e73d9a5839c63feaee84537d4e'),
    f'{FFMPEG_BUILD}-linux64-lgpl-shared-8.1.tar.xz': (_F, '179ac9ed630bb93420b17fd21a4c790cf32e10e6a171ea40decff096d103f727'),
    f'{FFMPEG_BUILD}-linuxarm64-lgpl-shared-8.1.tar.xz': (_F, 'beee96a1bfa055d68367d582e1d260b81c74ae3b9cdc2685d97f47df89e50cc9'),
    'static-ffmpeg-darwin-arm64.gz': (_M + 'ffmpeg-darwin-arm64.gz', '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa'),
    'static-ffprobe-darwin-arm64.gz': (_M + 'ffprobe-darwin-arm64.gz', 'd986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be'),
    'static-darwin-arm64.LICENSE': (_M + 'darwin-arm64.LICENSE', 'cb48bf09a11f5fb576cddb0431c8f5ed0a60157a9ec942adffc13907cbe083f2'),
    'static-ffmpeg-darwin-x64.gz': (_M + 'ffmpeg-darwin-x64.gz', '929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106'),
    'static-ffprobe-darwin-x64.gz': (_M + 'ffprobe-darwin-x64.gz', 'd4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186'),
    'static-darwin-x64.LICENSE': (_M + 'darwin-x64.LICENSE', '2e1d16c72fd74e12063776371da757322f8b77589386532f4fd8634bde7de1af'),
    # Complete source of the copyleft components shipped as binaries; published next to the packages.
    'ffmpeg-6.1.1.tar.xz': ('https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz',
                            '8684f4b00f94b85461884c3719382f1261f0d9eb3d59640a1f4ac0873616f968'),
    'mupdf-1.28.1-source.tar.gz': ('https://mupdf.com/downloads/archive/mupdf-1.28.1-source.tar.gz',
                                   'dc94c60b2537e2ac9a2d379dd3801545f84a3a302d15c9da358362a1270707c3'),
    'rcodesign.tar.gz': ('https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign%2F0.29.0/'
                         'apple-codesign-0.29.0-x86_64-unknown-linux-musl.tar.gz',
                         'dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002'),
}
PLATFORMS = {
    'win32-x64': dict(os='windows', label='Windows x64', file='Windows-x64', note='Windows 10 이상 · 64비트'),
    'darwin-arm64': dict(os='macos', label='macOS Apple Silicon', file='macOS-arm64', note='macOS 13 이상 · M 시리즈'),
    'darwin-x64': dict(os='macos', label='macOS Intel', file='macOS-x64', note='macOS 13 이상 · Intel'),
    'linux-x64': dict(os='linux', label='Linux x64', file='Linux-x64', note='glibc · Intel/AMD 64비트'),
    'linux-arm64': dict(os='linux', label='Linux ARM64', file='Linux-arm64', note='glibc · ARM 64비트'),
}
# Release assets that carry third-party source (GPL/AGPL corresponding source). File name in the release -> cache name.
THIRD_PARTY_SOURCES = {
    'Third-Party-Source-FFmpeg-6.1.1.tar.xz': 'ffmpeg-6.1.1.tar.xz',
    'Third-Party-Source-MuPDF-1.28.1.tar.gz': 'mupdf-1.28.1-source.tar.gz',
}
PROGRAM_FOLDERS = ('pixel', 'vector', 'press', 'cut', 'stage', 'board')
UI_FONTS = {'font-ui-400.woff2': 'Pretendard-Regular.woff2', 'font-ui-500.woff2': 'Pretendard-Medium.woff2',
            'font-ui-600.woff2': 'Pretendard-SemiBold.woff2', 'font-ui-700.woff2': 'Pretendard-Bold.woff2',
            'font-mono-400.woff2': 'NanumGothicCoding-Regular.woff2'}


# ---- helpers ------------------------------------------------------------------------------------
def sha256(path):
    with open(path, 'rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def fetch(name, cache):
    """Return a verified build input, downloading it into the cache when it is not there yet."""
    base, digest = INPUTS[name]
    target = cache / name
    if not target.is_file() or sha256(target) != digest:
        url = base if not base.endswith('/') else base + name
        print('  downloading', url, flush=True)
        cache.mkdir(parents=True, exist_ok=True)
        partial = target.with_suffix(target.suffix + '.part')
        urllib.request.urlretrieve(url, partial)
        partial.replace(target)
        if sha256(target) != digest:
            raise SystemExit(f'{name}: checksum mismatch; delete the file and try again.')
    return target


def copy_tree(source, dest, skip=()):
    for item in sorted(Path(source).rglob('*')):
        relative = item.relative_to(source)
        if not item.is_file() or any(part in skip for part in relative.parts) or relative.as_posix() in skip:
            continue
        target = Path(dest) / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(item, target)


def fresh(path):
    if path.exists():
        shutil.rmtree(path)
    path.mkdir(parents=True)
    return path


def extract_zip(archive, dest):
    """Extract keeping symbolic links and executable bits (needed for macOS app bundles)."""
    dest = Path(dest).resolve()
    with zipfile.ZipFile(archive) as source:
        links = []
        for item in source.infolist():
            relative = Path(item.filename)
            assert not relative.is_absolute() and '..' not in relative.parts, item.filename
            path = dest / relative
            mode = item.external_attr >> 16
            if stat.S_ISLNK(mode):
                links.append((path, source.read(item).decode()))
            elif item.is_dir():
                path.mkdir(parents=True, exist_ok=True)
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                with source.open(item) as reader, open(path, 'wb') as writer:
                    shutil.copyfileobj(reader, writer)
                path.chmod(stat.S_IMODE(mode) or 0o644)
        for path, target in links:
            assert not Path(target).is_absolute() and (path.parent / target).resolve().is_relative_to(dest)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.symlink_to(target)


def write_zip(directory, archive, top=None):
    """Zip a folder (optionally under a top-level folder name) keeping links and modes."""
    directory = Path(directory)
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as output:
        for base, folders, files in os.walk(directory, followlinks=False):
            folders.sort()
            for name in sorted(folders + files):
                path = Path(base) / name
                relative = path.relative_to(directory).as_posix()
                if top:
                    relative = top + '/' + relative
                if path.is_symlink():
                    info = zipfile.ZipInfo(relative)
                    info.create_system = 3
                    info.external_attr = (stat.S_IFLNK | 0o755) << 16
                    output.writestr(info, os.readlink(path))
                elif path.is_file():
                    info = zipfile.ZipInfo.from_file(path, relative, strict_timestamps=False)
                    info.compress_type = zipfile.ZIP_STORED if path.suffix in ('.zip', '.gz', '.br', '.woff2', '.mp4', '.png', '.jpg') else zipfile.ZIP_DEFLATED
                    with open(path, 'rb') as reader, output.open(info, 'w') as writer:
                        shutil.copyfileobj(reader, writer, 1024 * 1024)


# ---- shared pieces ------------------------------------------------------------------------------
def office_engine(dest):
    """Rebuild the Brotli-encoded LibreOffice engine from its repository-sized segments."""
    expected = json.loads((ROOT / 'office/office/runtime-manifest.json').read_text())['soffice.wasm']
    data = b''.join(part.read_bytes() for part in sorted((ROOT / 'engine').glob('soffice.wasm.part*')))
    if len(data) != expected['size'] or hashlib.sha256(data).hexdigest() != expected['sha256']:
        raise SystemExit('engine/soffice.wasm.part* do not rebuild the pinned Office engine.')
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)


def studio_kit(dest, engine_packs):
    """The /__studio/ folder: interface tokens, icons, fonts and the language resources."""
    dest.mkdir(parents=True, exist_ok=True)
    for name in ('ui.css', 'icons.js'):
        shutil.copyfile(ROOT / 'shared' / name, dest / name)
    shutil.copyfile(ROOT / 'shared/icons/icon.svg', dest / 'icon.svg')
    for name, source in UI_FONTS.items():
        shutil.copyfile(ROOT / 'office/rhwp/fonts' / source, dest / name)
    for name in ('locale.js', 'locale.css', 'engine.js'):
        shutil.copyfile(ROOT / 'localisation' / name, dest / name)
    for table in (ROOT / 'localisation').glob('strings-*.json'):
        shutil.copyfile(table, dest / table.name)
    if engine_packs:
        copy_tree(ROOT / 'localisation/engine', dest / 'engine')


def office_site(dest):
    """Writer, Calc and Impress pages with the engine in place."""
    copy_tree(ROOT / 'office', dest)
    office_engine(dest / 'office/runtime/soffice.wasm')


def licenses(dest):
    copy_tree(ROOT / 'licenses', dest)
    shutil.copyfile(ROOT / 'LICENSE', dest / 'AGPL-3.0.txt')
    copy_tree(ROOT / 'office/rhwp/fonts/licenses', dest / 'fonts')
    shutil.copyfile(ROOT / 'office/rhwp/fonts/SourceHanSerifK-OFL.txt', dest / 'fonts/SourceHanSerifK-OFL.txt')
    shutil.copyfile(ROOT / 'office/vendor/mupdf/LICENSE', dest / 'MuPDF-AGPL-3.0.txt')
    shutil.copyfile(ROOT / 'office/vendor/tesseract/LICENSE.md', dest / 'Tesseract.js-LICENSE.md')
    for name in ('MPL-2.0.txt', 'LGPL-3.0.txt', 'Qt-LGPL-3.0.txt'):
        shutil.copyfile(ROOT / 'office/office/licenses' / name, dest / ('LibreOffice-' + name))


# ---- web edition --------------------------------------------------------------------------------
def downloads_catalogue(out, files=None):
    """downloads.json for the launcher's Downloads page. Links point at the GitHub release."""
    base = f'{REPOSITORY}/releases/download/{RELEASE_TAG}/'
    desktop = []
    for platform, meta in PLATFORMS.items():
        name = f'Lucid-Studio-{VERSION}-{meta["file"]}.zip'
        built = out / name
        if files is not None and name not in files:
            continue
        entry = dict(os=meta['os'], platform=platform, label=meta['label'], note=meta['note'], name=name, url=base + name)
        if built.is_file():
            entry.update(size=built.stat().st_size, sha256=sha256(built))
        desktop.append(entry)
    source = f'Lucid-Studio-{VERSION}-Source.zip'
    return dict(version=VERSION, page=f'{REPOSITORY}/releases/tag/{RELEASE_TAG}', desktop=desktop,
                source=dict(name=source, url=base + source))


def build_web(out):
    site = fresh(out / 'web')
    office_site(site)
    studio_kit(site / '__studio', engine_packs=True)
    copy_tree(ROOT / 'web', site)
    copy_tree(ROOT / 'apps/shell', site)                              # launcher at the site root
    shutil.copyfile(ROOT / 'desktop/host/studio/programs.json', site / 'studio/programs.json')
    for program in PROGRAM_FOLDERS:
        copy_tree(ROOT / 'apps' / program, site / 'studio' / program)
    copy_tree(ROOT / 'apps/common', site / 'studio', skip=('modules',))  # helpers the editors import as ../name
    for program in ('press', 'vector'):
        copy_tree(ROOT / 'apps/common/modules', site / 'studio' / program / 'modules')
    licenses(site / 'studio/licenses')
    (site / 'studio/downloads.json').write_text(json.dumps(downloads_catalogue(out), ensure_ascii=False, indent=1) + '\n')
    count = sum(1 for item in site.rglob('*') if item.is_file())
    print(f'web: {count} files in {site}')
    return site


# ---- web edition for plain static hosts ---------------------------------------------------------
# GitHub Pages and similar hosts cannot send the cross-origin isolation headers or mark files as Brotli.
# This variant adds a service worker that supplies the headers and serves the engine from gzip copies.
PAGES_WORKER = """// Lucid Studio service worker for static hosts that cannot set response headers.
// 1. Adds the cross-origin isolation headers the Office engine needs (SharedArrayBuffer).
// 2. Serves the engine files from their .gz copies, unpacked on the fly.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || (request.cache === 'only-if-cached' && request.mode !== 'same-origin')) return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  const engine = /\\/office\\/runtime\\/soffice\\.(wasm|data)$/.test(url.pathname);
  event.respondWith((async () => {
    const response = await (engine ? fetch(url.href + '.gz') : fetch(request));
    if (!response.ok && response.status !== 206 && response.status !== 304) return response;
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    let body = response.body;
    if (engine) {
      body = response.body.pipeThrough(new DecompressionStream('gzip'));
      headers.delete('Content-Length'); headers.delete('Content-Encoding');
      headers.set('Content-Type', url.pathname.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
    }
    return new Response(response.status === 304 ? null : body, {status:response.status, statusText:response.statusText, headers});
  })());
});
"""
PAGES_REGISTER = """
/* Static-host edition: start the service worker that supplies isolation headers, then reload once under its control. */
(() => {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const root = new URL('..', document.currentScript.src);
  navigator.serviceWorker.register(new URL('studio-sw.js', root), {scope:root.pathname}).then(() => {
    if (window.crossOriginIsolated) { try { sessionStorage.removeItem('lucid.isolation-reload'); } catch {} return; }
    const reload = () => { try { if (sessionStorage.getItem('lucid.isolation-reload')) return; sessionStorage.setItem('lucid.isolation-reload', '1'); } catch {} location.reload(); };
    if (navigator.serviceWorker.controller) reload();
    else navigator.serviceWorker.addEventListener('controllerchange', reload, {once:true});
  }).catch(error => console.warn('Lucid Studio service worker:', error.message));
})();
"""


def build_pages(out):
    web = build_web(out)
    site = out / 'pages'
    if site.exists():
        shutil.rmtree(site)
    web.rename(site)
    (site / '.nojekyll').write_text('')
    (site / '_headers').unlink(missing_ok=True)
    (site / 'studio-sw.js').write_text(PAGES_WORKER)
    locale = site / '__studio/locale.js'
    locale.write_text(locale.read_text() + PAGES_REGISTER)
    # Brotli -> gzip for the two engine files (Node.js has the Brotli decoder; browsers can unpack gzip streams).
    runtime = site / 'office/runtime'
    script = "const z=require('zlib'),f=require('fs');for(const n of ['soffice.wasm','soffice.data']){const p=process.argv[1]+'/'+n;f.writeFileSync(p+'.gz',z.gzipSync(z.brotliDecompressSync(f.readFileSync(p)),{level:9}));f.unlinkSync(p)}"
    subprocess.run(['node', '-e', script, str(runtime)], check=True)
    sizes = {item.name: item.stat().st_size for item in runtime.glob('soffice.*.gz')}
    if max(sizes.values()) > 95 * 1024 * 1024:
        raise SystemExit(f'Engine file too large for a Git-hosted site: {sizes}')
    print(f'pages: {site} (engine as gzip: {sizes})')
    return site


# ---- desktop app folder -------------------------------------------------------------------------
def build_app(app):
    """The Electron application folder (what goes into resources/app)."""
    fresh(app)
    copy_tree(ROOT / 'desktop', app)
    copy_tree(ROOT / 'apps', app / 'apps')
    studio_kit(app / 'host/bridge', engine_packs=False)
    office_site(app / 'office/www')
    studio_kit(app / 'office/www/__studio', engine_packs=True)
    licenses(app / 'licenses')
    shutil.copyfile(ROOT / 'shared/icons/icon.png', app / 'icon.png')
    (app / 'apps/shell/downloads.json').write_text(json.dumps(downloads_catalogue(app.parent), ensure_ascii=False, indent=1) + '\n')
    for unused in ('office/www/_headers', 'office/www/rhwp/sw.js', 'office/www/rhwp/manifest.webmanifest'):
        (app / unused).unlink(missing_ok=True)
    return app


def ffmpeg_for(platform, vendor, cache):
    """Unpack ffmpeg and ffprobe for one platform into resources/vendor/<platform>/."""
    vendor.mkdir(parents=True, exist_ok=True)
    if platform.startswith('darwin'):
        arch = platform.split('-')[1]
        for tool in ('ffmpeg', 'ffprobe'):
            with gzip.open(fetch(f'static-{tool}-darwin-{arch}.gz', cache)) as packed, open(vendor / tool, 'wb') as output:
                shutil.copyfileobj(packed, output)
            (vendor / tool).chmod(0o755)
        shutil.copyfile(fetch(f'static-darwin-{arch}.LICENSE', cache), vendor / 'LICENSE.txt')
        (vendor / 'SOURCE.txt').write_text(MAC_FFMPEG_SOURCE.format(repository=REPOSITORY, tag=RELEASE_TAG))
        return
    if platform == 'win32-x64':
        with zipfile.ZipFile(fetch(f'{FFMPEG_BUILD}-win64-lgpl-shared-8.1.zip', cache)) as archive:
            for item in archive.infolist():
                parts = Path(item.filename).parts
                keep = len(parts) == 3 and parts[1] == 'bin' and (parts[2].endswith('.dll') or parts[2] in ('ffmpeg.exe', 'ffprobe.exe'))
                if keep or (len(parts) == 2 and parts[1] == 'LICENSE.txt'):
                    target = vendor / ('bin/' + parts[2] if keep else 'LICENSE.txt')
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(archive.read(item))
    else:
        name = f'{FFMPEG_BUILD}-{"linux64" if platform == "linux-x64" else "linuxarm64"}-lgpl-shared-8.1.tar.xz'
        with tarfile.open(fetch(name, cache)) as archive:
            for member in archive:
                parts = Path(member.name).parts
                if len(parts) == 3 and ((parts[1] == 'bin' and parts[2] in ('ffmpeg', 'ffprobe')) or (parts[1] == 'lib' and '.so' in parts[2])):
                    target = vendor / parts[1] / parts[2]
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if member.issym():
                        target.unlink(missing_ok=True)
                        target.symlink_to(member.linkname)
                    elif member.isfile():
                        target.write_bytes(archive.extractfile(member).read())
                        target.chmod(0o755)
                elif len(parts) == 2 and parts[1] == 'LICENSE.txt':
                    (vendor / 'LICENSE.txt').write_bytes(archive.extractfile(member).read())
    (vendor / 'SOURCE.txt').write_text(f'FFmpeg LGPL shared build {FFMPEG_BUILD} from https://github.com/BtbN/FFmpeg-Builds ({FFMPEG_TAG}).\n'
                                       'Licence: LGPL-3.0-or-later (built with --enable-version3; the full text is LICENSE.txt in this folder).\n'
                                       'No GPL or non-free parts are enabled. Source: https://github.com/FFmpeg/FFmpeg (release/8.1, revision\n'
                                       f'{FFMPEG_BUILD.split("-g")[-1]}) and the build scripts at https://github.com/BtbN/FFmpeg-Builds/tree/{FFMPEG_TAG}.\n'
                                       'The libraries are separate files and can be replaced with another build of the same version.\n')


MAC_FFMPEG_SOURCE = """FFmpeg 6.1.1 (macOS) - static ffmpeg and ffprobe executables from https://github.com/eugeneware/ffmpeg-static (tag b6.1.1).
Licence: GPL-3.0-or-later (full text: LICENSE.txt in this folder). They run as separate programs; Lucid Studio starts them as
child processes and does not link to them.

Corresponding source: the complete FFmpeg 6.1.1 source is published next to this package as
  {repository}/releases/download/{tag}/Third-Party-Source-FFmpeg-6.1.1.tar.xz
(identical to https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz, SHA-256 8684f4b00f94b85461884c3719382f1261f0d9eb3d59640a1f4ac0873616f968).
The configuration used for these executables is printed by "ffmpeg -buildconf".

Written offer: for at least three years after this release, anyone may request a copy of the corresponding source
(including the build configuration) on a physical medium for no more than the cost of distribution, by opening an issue at
  {repository}/issues
"""
README_TEXT = """Lucid Studio {version} ({label})
====================================

런처와 모든 프로그램이 들어 있는 무설치 합본입니다.
Studio: Pixel · Vector · Press · Cut · Stage · Board      Office: Writer · Calc · Impress

실행
  Windows  압축을 모두 푼 뒤 "Lucid Studio.exe" 를 실행합니다.
           서명되지 않은 빌드이므로 SmartScreen 이 나타나면 "추가 정보 > 실행"을 선택하세요.
  macOS    "Lucid Studio.app" 을 응용 프로그램 폴더로 옮긴 뒤 처음 한 번은 Control-클릭 > 열기로 실행합니다.
           Apple 공증을 받지 않은 빌드입니다. 열리지 않으면 터미널에서
           xattr -cr "/Applications/Lucid Studio.app"  을 실행한 뒤 다시 여세요.
  Linux    폴더 안의 ./lucid-studio 를 실행합니다. 샌드박스 오류가 나면 ./Start-Lucid-Studio.sh 를 사용하세요.

데이터
  Windows · Linux: 실행 파일 옆 LucidStudio-Data 폴더(쓰기 가능할 때). macOS: ~/Library/Application Support/Lucid Studio

라이선스
  resources/app/licenses 폴더(맥은 Lucid Studio.app/Contents/Resources/app/licenses)에 고지가 있습니다.
  소스: {repository}/releases/tag/{tag}
"""
LINUX_START = """#!/bin/sh
# Starts Lucid Studio. Some distributions restrict the Chromium sandbox for unpacked applications;
# when the normal start fails immediately, the second attempt runs without the namespace sandbox.
here="$(cd "$(dirname "$0")" && pwd)"
"$here/lucid-studio" "$@" && exit 0
echo "Retrying without the Chromium sandbox (see README.txt)." >&2
exec "$here/lucid-studio" --no-sandbox "$@"
"""
DESKTOP_ENTRY = """[Desktop Entry]
Type=Application
Name=Lucid Studio
Comment=Image, vector, layout, video, 3D, board and office programs in one launcher
Exec=lucid-studio %F
Icon=lucid-studio
Categories=Graphics;Office;AudioVideo;
"""


def sign_mac(bundle, cache, work):
    """Ad-hoc signature with rcodesign (no Apple account): keeps the bundle seal consistent after our changes."""
    tool = work / 'rcodesign'
    if not tool.is_file():
        with tarfile.open(fetch('rcodesign.tar.gz', cache)) as archive:
            member = next(m for m in archive if m.name.endswith('/rcodesign'))
            tool.write_bytes(archive.extractfile(member).read())
        tool.chmod(0o755)
    for seal in list(bundle.rglob('_CodeSignature')):
        shutil.rmtree(seal)
    log = subprocess.run([str(tool), '-C', '/dev/null', 'sign', str(bundle)], capture_output=True, text=True)
    text = log.stdout + log.stderr
    if log.returncode or 'could not find main executable' in text or 'bundle has no main executable' in text:
        raise SystemExit('macOS ad-hoc signing failed:\n' + text[-2000:])


def brand_windows(executable):
    """Set the icon and product strings of the Windows executable (optional; needs Node.js)."""
    if not shutil.which('npx'):
        print('  note: Node.js not found; the Windows executable keeps the stock Electron icon.')
        return
    numbers = (VERSION.split('.') + ['0'])[:4]
    command = ['npx', '--yes', 'resedit-cli@2.0.0', '--in', str(executable), '--out', str(executable), '--icon', '1,' + str(ROOT / 'shared/icons/icon.ico'),
               '--product-name', 'Lucid Studio', '--file-description', 'Lucid Studio', '--company-name', 'Lucid Studio contributors',
               '--product-version', '.'.join(numbers), '--file-version', '.'.join(numbers), '--original-filename', 'Lucid Studio.exe', '--internal-name', 'Lucid Studio']
    done = subprocess.run(command, capture_output=True, text=True)
    if done.returncode:
        print('  note: icon step skipped:', (done.stderr or done.stdout).strip().splitlines()[-1:] or '')


def build_desktop(platform, out, cache, app):
    meta = PLATFORMS[platform]
    system, arch = platform.split('-')
    work = out / 'work'
    work.mkdir(parents=True, exist_ok=True)
    stage = fresh(work / platform)
    top = 'Lucid Studio' if system != 'darwin' else None
    home = stage / 'Lucid Studio' if top else stage
    home.mkdir(parents=True, exist_ok=True)
    extract_zip(fetch(f'electron-v{ELECTRON}-{platform}.zip', cache), home)
    if system == 'darwin':
        bundle = home / 'Lucid Studio.app'
        (home / 'Electron.app').rename(bundle)
        resources = bundle / 'Contents/Resources'
        helpers = {'Electron Helper': 'helper', 'Electron Helper (GPU)': 'helper.GPU',
                   'Electron Helper (Renderer)': 'helper.renderer', 'Electron Helper (Plugin)': 'helper.Plugin'}
        targets = [(bundle, 'studio.lucid.studio')] + [(bundle / 'Contents/Frameworks' / (name + '.app'), 'studio.lucid.studio.' + suffix) for name, suffix in helpers.items()]
        for folder, identifier in targets:
            plist = folder / 'Contents/Info.plist'
            info = plistlib.loads(plist.read_bytes())
            # Helper bundles ship without CFBundleExecutable; the signing tool needs it to find their program.
            info.update(CFBundleIdentifier=identifier, CFBundleVersion=VERSION, CFBundleShortVersionString=VERSION,
                        CFBundleExecutable='Electron' if folder == bundle else folder.stem, CFBundlePackageType='APPL')
            if folder == bundle:
                info.update(CFBundleName='Lucid Studio', CFBundleDisplayName='Lucid Studio', CFBundleIconFile='electron.icns',
                            LSApplicationCategoryType='public.app-category.productivity', NSHumanReadableCopyright='Lucid Studio contributors. AGPL-3.0-or-later.')
            plist.write_bytes(plistlib.dumps(info))
        shutil.copyfile(ROOT / 'shared/icons/icon.icns', resources / 'electron.icns')
    else:
        resources = home / 'resources'
        if system == 'win32':
            (home / 'electron.exe').rename(home / 'Lucid Studio.exe')
            brand_windows(home / 'Lucid Studio.exe')
        else:
            (home / 'electron').rename(home / 'lucid-studio')
            (home / 'Start-Lucid-Studio.sh').write_text(LINUX_START)
            (home / 'Start-Lucid-Studio.sh').chmod(0o755)
            (home / 'lucid-studio.desktop').write_text(DESKTOP_ENTRY)
            shutil.copyfile(ROOT / 'shared/icons/icon-256.png', home / 'lucid-studio.png')
    (resources / 'default_app.asar').unlink(missing_ok=True)
    shutil.copytree(app, resources / 'app')
    ffmpeg_for(platform, resources / 'vendor' / platform, cache)
    (home / 'README.txt').write_text(README_TEXT.format(version=VERSION, label=meta['label'], repository=REPOSITORY, tag=RELEASE_TAG))
    if system == 'darwin':
        sign_mac(bundle, cache, work)
    archive = out / f'Lucid-Studio-{VERSION}-{meta["file"]}.zip'
    partial = archive.with_suffix('.zip.part')
    write_zip(stage, partial)
    partial.replace(archive)
    shutil.rmtree(stage)
    print(f'{platform}: {archive.name} {archive.stat().st_size / 1048576:.0f} MB sha256 {sha256(archive)}', flush=True)
    return archive


# ---- source archive -----------------------------------------------------------------------------
def build_source(out):
    archive = out / f'Lucid-Studio-{VERSION}-Source.zip'
    skip = {'.git', 'dist', '.cache', 'node_modules', '__pycache__'}
    top = f'Lucid-Studio-{VERSION}-Source'
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9, allowZip64=True) as output:
        for path in sorted(ROOT.rglob('*')):
            relative = path.relative_to(ROOT)
            if not path.is_file() or any(part in skip for part in relative.parts):
                continue
            packed = path.suffix in ('.woff2', '.mp4', '.png', '.gz', '.ogg') or path.name.startswith('soffice.')
            output.write(path, top + '/' + relative.as_posix(), zipfile.ZIP_STORED if packed else zipfile.ZIP_DEFLATED)
    print(f'source: {archive.name} {archive.stat().st_size / 1048576:.0f} MB sha256 {sha256(archive)}')
    return archive


def third_party_sources(out, cache):
    """Copy the pinned FFmpeg and MuPDF source archives into the release folder."""
    for release_name, cache_name in THIRD_PARTY_SOURCES.items():
        shutil.copyfile(fetch(cache_name, cache), out / release_name)
        print('third-party source:', release_name)


def checksums(out):
    files = sorted(out.glob('Lucid-Studio-*.zip')) + sorted(out.glob('Third-Party-Source-*'))
    lines = [f'{sha256(item)}  {item.name}\n' for item in files]
    (out / 'SHA256SUMS.txt').write_text(''.join(lines))
    print(''.join(lines), end='')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('target', choices=['web', 'pages', 'app', 'desktop', 'source', 'all'])
    parser.add_argument('-p', '--platform', action='append', choices=list(PLATFORMS), help='desktop platform (repeatable); default: all')
    parser.add_argument('--out', type=Path, default=ROOT / 'dist')
    parser.add_argument('--cache', type=Path, default=ROOT / '.cache')
    options = parser.parse_args()
    out = options.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    if options.target in ('source', 'all'):
        build_source(out)
    if options.target in ('app', 'desktop', 'all'):
        app = build_app(out / 'app')
        if options.target != 'app':
            for platform in options.platform or list(PLATFORMS):
                build_desktop(platform, out, options.cache.resolve(), app)
    if options.target in ('web', 'all'):
        build_web(out)
    if options.target == 'pages':
        build_pages(out)
    if options.target == 'all':
        third_party_sources(out, options.cache.resolve())
    if options.target in ('desktop', 'all'):
        checksums(out)


if __name__ == '__main__':
    sys.exit(main())
