"""
Makes a character model from Mixamo smaller, so the game loads faster.

Mixamo puts its pictures inside the FBX file, often at 4096x4096. This tool shrinks them:
- Pictures the game shows (color, face) get at most --size pixels on a side, 1024 unless you say otherwise.
- Pictures the game does not use (normal, specular, glossiness and so on) become 16x16.
The file is changed in place. Run it again any time: pictures that are already small enough are left as they are.

Needs Python 3 and the Pillow package (pip install pillow).

    python tools/shrink-model.py public/characters/amy/model.fbx
    python tools/shrink-model.py public/characters/amy/model.fbx --size 512
    python tools/shrink-model.py public/characters/amy/model.fbx --list
"""

import argparse
import io
import struct
import sys

try:
    from PIL import Image
except ImportError:
    sys.exit('This tool needs Pillow. Install it with: pip install pillow')

# Words in a picture's file name that mean the game does not use it. The game only shows the color.
UNUSED_PICTURES = ('normal', 'spec', 'gloss', 'rough', 'metal', 'bump', 'height', 'occlusion', '_ao')
UNUSED_SIZE = 16

ARRAY_TYPES = set(b'fdlib')
FIXED_SIZES = {ord('Y'): 2, ord('C'): 1, ord('I'): 4, ord('F'): 4, ord('D'): 8, ord('L'): 8}


class Node:
    """One record of a binary FBX file: a name, its values and the records inside it."""

    def __init__(self, name, props, children, has_end_marker):
        self.name = name
        self.props = props
        self.children = children
        self.has_end_marker = has_end_marker


class FbxFile:
    def __init__(self, path):
        data = open(path, 'rb').read()
        if not data.startswith(b'Kaydara FBX Binary'):
            sys.exit(f'{path} is not a binary FBX file. Download it from Mixamo as "FBX Binary (.fbx)".')
        version = struct.unpack_from('<I', data, 23)[0]
        self.wide = version >= 7500
        self.header = data[:27]
        self.nodes = []
        pos = 27
        while True:
            node, pos = self._read_node(data, pos)
            if node is None:
                break
            self.nodes.append(node)
        self.footer = data[pos:]

    @property
    def _end_marker_size(self):
        return 25 if self.wide else 13

    def _read_node(self, data, pos):
        if self.wide:
            end, prop_count, props_length = struct.unpack_from('<QQQ', data, pos)
            pos += 24
        else:
            end, prop_count, props_length = struct.unpack_from('<III', data, pos)
            pos += 12
        name_length = data[pos]
        pos += 1
        if end == 0:
            return None, pos + name_length

        name = data[pos:pos + name_length].decode('ascii')
        pos += name_length
        props_start = pos
        props = []
        for _ in range(prop_count):
            start = pos
            kind = data[pos]
            pos += 1
            if kind in FIXED_SIZES:
                pos += FIXED_SIZES[kind]
            elif kind in ARRAY_TYPES:
                pos += 12 + struct.unpack_from('<III', data, pos)[2]
            elif kind in (ord('S'), ord('R')):
                pos += 4 + struct.unpack_from('<I', data, pos)[0]
            else:
                sys.exit(f'Unknown value type {chr(kind)!r} in {name}')
            props.append(bytes(data[start:pos]))
        assert pos == props_start + props_length, name

        children = []
        has_end_marker = False
        while pos < end:
            if end - pos == self._end_marker_size and not any(data[pos:end]):
                has_end_marker = True
                pos = end
                break
            child, pos = self._read_node(data, pos)
            children.append(child)
        assert pos == end, name
        return Node(name, props, children, has_end_marker), pos

    def _write_node(self, node, out):
        start = out.tell()
        out.write(b'\0' * (24 if self.wide else 12))
        name = node.name.encode('ascii')
        out.write(bytes([len(name)]) + name)
        for prop in node.props:
            out.write(prop)
        for child in node.children:
            self._write_node(child, out)
        if node.has_end_marker:
            out.write(b'\0' * self._end_marker_size)
        end = out.tell()
        out.seek(start)
        props_length = sum(len(prop) for prop in node.props)
        out.write(struct.pack('<QQQ' if self.wide else '<III', end, len(node.props), props_length))
        out.seek(end)

    def save(self, path):
        out = io.BytesIO()
        out.write(self.header)
        for node in self.nodes:
            self._write_node(node, out)
        out.write(b'\0' * self._end_marker_size)
        out.write(self.footer)
        with open(path, 'wb') as file:
            file.write(out.getvalue())

    def pictures(self):
        """Every picture inside the file, as (file name, the record that holds its bytes)."""
        for top in self.nodes:
            if top.name != 'Objects':
                continue
            for video in (child for child in top.children if child.name == 'Video'):
                content = next((c for c in video.children if c.name == 'Content'), None)
                names = [c for c in video.children if c.name in ('RelativeFilename', 'Filename')]
                file_name = text_of(names[0].props[0]) if names else '?'
                if content and content.props and content.props[0][:1] == b'R' and len(content.props[0]) > 5:
                    yield file_name.replace('\\', '/').rsplit('/', 1)[-1], content


def text_of(prop):
    return prop[5:].decode('utf-8', 'replace')


def picture_bytes(content):
    return content.props[0][5:]


def set_picture_bytes(content, blob):
    content.props[0] = b'R' + struct.pack('<I', len(blob)) + blob


def shrunk(blob, file_name, size):
    """The picture at most size pixels on a side, in its own format. None if it already fits."""
    image = Image.open(io.BytesIO(blob))
    if max(image.size) <= size:
        return None

    scale = size / max(image.size)
    resized = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.LANCZOS)
    out = io.BytesIO()
    if image.format == 'JPEG':
        resized.convert('RGB').save(out, 'JPEG', quality=90)
    else:
        resized.save(out, image.format or 'PNG', optimize=True)
    return out.getvalue()


def main():
    parser = argparse.ArgumentParser(description='Shrinks the pictures inside a Mixamo FBX model.')
    parser.add_argument('model', help='the FBX file, for example public/characters/amy/model.fbx')
    parser.add_argument('--size', type=int, default=1024, help='largest side of the pictures the game shows (default 1024)')
    parser.add_argument('--list', action='store_true', help='only show the pictures, change nothing')
    args = parser.parse_args()

    fbx = FbxFile(args.model)
    before = sum(len(picture_bytes(content)) for _, content in fbx.pictures())
    changed = False
    for file_name, content in fbx.pictures():
        blob = picture_bytes(content)
        width, height = Image.open(io.BytesIO(blob)).size
        unused = any(word in file_name.lower() for word in UNUSED_PICTURES)
        if args.list:
            use = 'not used' if unused else 'shown'
            print(f'{file_name}: {width}x{height}, {len(blob) / 1e6:.1f} MB, {use}')
            continue

        smaller = shrunk(blob, file_name, UNUSED_SIZE if unused else args.size)
        if smaller is None:
            print(f'{file_name}: {width}x{height}, already small enough')
            continue
        set_picture_bytes(content, smaller)
        changed = True
        print(f'{file_name}: {width}x{height} -> {len(blob) / 1e6:.1f} MB to {len(smaller) / 1e6:.2f} MB')

    if args.list:
        print(f'Pictures in all: {before / 1e6:.1f} MB')
        return
    if not changed:
        print('Nothing to shrink.')
        return

    fbx.save(args.model)
    after = sum(len(picture_bytes(content)) for _, content in FbxFile(args.model).pictures())
    print(f'Pictures went from {before / 1e6:.1f} MB to {after / 1e6:.1f} MB.')


if __name__ == '__main__':
    main()
