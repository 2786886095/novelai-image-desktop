package com.codex.novelai.novelai_mobile;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import javax.xml.parsers.SAXParserFactory;
import org.xml.sax.*;
import org.xml.sax.helpers.DefaultHandler;

/** Read-only export snapshot. A large XML text node is never built in memory. */
public final class BackupPreferenceSnapshot extends DefaultHandler {
    private static final int MAX_VALUE = 16 * 1024 * 1024;
    private static final int MAX_KEYS = 4096;
    private static final long MAX_SOURCE = 1024L * 1024 * 1024;
    private final File stage;
    private final File privateKvDir;
    private final Writer index;
    private final HashSet<String> keys = new HashSet<>();
    private int depth, number, characters;
    private long writtenCharacters;
    private String key, type, scalar;
    private Writer value;
    private File file;
    private boolean oversized, rootSeen;

    private BackupPreferenceSnapshot(File stage, File privateKvDir, Writer index) {
        this.stage = stage;
        this.privateKvDir = privateKvDir;
        this.index = index;
    }

    /** Android treats a journal .bak as authoritative if present. Do not rename either file. */
    private static File source(File root) {
        File journal = new File(root, "FlutterSharedPreferences.xml.bak");
        return journal.exists() ? journal : new File(root, "FlutterSharedPreferences.xml");
    }

    public static void write(File root, File stage) throws Exception {
        write(root, null, stage);
    }

    public static void write(File root, File privateKvDir, File stage) throws Exception {
        File selected = source(root);
        long bytes = selected.length(), modified = selected.lastModified();
        if (!selected.isFile() || bytes <= 0 || bytes > MAX_SOURCE)
            throw new IOException("Legacy preferences source unavailable or too large");
        try {
            parseIntoStage(selected, privateKvDir, stage, false);
        } catch (SAXParseException | NulByteInPreferencesException parseError) {
            clearStage(stage);
            parseIntoStage(selected, privateKvDir, stage, true);
        }
        if (!source(root).equals(selected) || selected.length() != bytes
            || selected.lastModified() != modified) {
            throw new IOException("Legacy preferences changed while reading");
        }
    }

    private static void clearStage(File stage) throws IOException {
        File[] files = stage.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isFile() && !f.delete()) {
                throw new IOException("Unable to clear temporary snapshot stage");
            }
        }
    }

    private static void parseIntoStage(File selected, File privateKvDir, File stage, boolean sanitizeXml10)
            throws Exception {
        XMLReader reader = SAXParserFactory.newInstance().newSAXParser().getXMLReader();
        // SharedPreferences XML never needs declarations beyond <?xml ...?>.
        // The input guard rejects all <! constructs before the parser sees
        // them, including DTDs/XXE, even across a read-buffer boundary.
        reader.setEntityResolver((publicId, systemId) -> {
            throw new SAXException("Unexpected external entity");
        });
        try (InputStream raw = new BufferedInputStream(new FileInputStream(selected), 65536);
             InputStream sanitized = sanitizeXml10
                 ? new LegacyPreferenceOffloader.Xml10SanitizingInputStream(raw)
                 : raw;
             InputStream input = new GuardedInput(sanitized);
             Writer index = writer(new File(stage, "index.tsv"))) {
            BackupPreferenceSnapshot handler = new BackupPreferenceSnapshot(stage, privateKvDir, index);
            reader.setContentHandler(handler);
            reader.setErrorHandler(handler);
            try {
                reader.parse(new InputSource(input));
                if (!handler.rootSeen || handler.depth != 0 || handler.keys.isEmpty())
                    throw new IOException("Empty or incomplete legacy preferences");
            } finally {
                if (handler.value != null) handler.value.close();
            }
        }
    }

    private static Writer writer(File output) throws IOException {
        return new BufferedWriter(new OutputStreamWriter(
            new FileOutputStream(output), StandardCharsets.UTF_8), 8192);
    }

    @Override public void startElement(String uri, String local, String tag, Attributes attrs)
            throws SAXException {
        depth++;
        if (depth == 1) {
            if (!"map".equals(tag) || rootSeen) throw new SAXException("Invalid map");
            rootSeen = true;
            return;
        }
        if (depth != 2) {
            if ("unsupported".equals(type)) return;
            throw new SAXException("Unexpected nesting in preferences");
        }
        key = attrs.getValue("name");
        if (key == null || !key.startsWith("flutter.")) {
            key = null;
            type = "unsupported";
            return;
        }
        key = key.substring("flutter.".length());
        if (key.isEmpty() || key.length() > 256 || key.indexOf('\t') >= 0
            || key.indexOf('\n') >= 0 || key.indexOf('\r') >= 0
            || keys.size() >= MAX_KEYS || !keys.add(key)) {
            throw new SAXException("Invalid or duplicate preference key");
        }
        type = tag;
        characters = 0;
        oversized = false;
        scalar = attrs.getValue("value");
        if ("string".equals(type)) {
            file = new File(stage, "value-" + number);
            try { value = writer(file); }
            catch (IOException e) { throw new SAXException(e); }
        } else if (!("int".equals(type) || "long".equals(type)
            || "float".equals(type) || "double".equals(type) || "boolean".equals(type))) {
            type = "unsupported";
        }
    }

    @Override public void characters(char[] text, int off, int size) throws SAXException {
        if (depth != 2 || value == null) return;
        try {
            characters += size;
            if (characters > MAX_VALUE) {
                value.close();
                value = null;
                if (!file.delete()) throw new IOException("Cannot discard oversized temporary value");
                oversized = true;
                return;
            }
            writtenCharacters += size;
            if (writtenCharacters > 256L * 1024 * 1024)
                throw new IOException("Legacy preference snapshot exceeds temporary data limit");
            value.write(text, off, size);
        } catch (IOException e) { throw new SAXException(e); }
    }

    @Override public void endElement(String uri, String local, String tag) throws SAXException {
        if (depth-- != 2 || key == null) return;
        try {
            if (value != null) {
                value.close();
                value = null;
                if (file.length() > MAX_VALUE) {
                    if (!file.delete()) throw new IOException("Cannot discard oversized temporary value");
                    oversized = true;
                } else if (privateKvDir != null && "string".equals(type) && !oversized
                        && file.length() == LegacyPreferenceOffloader.SENTINEL_PREFIX.length() + 64) {
                    resolveOffloadedValue();
                }
            }
            String payload = "";
            if (oversized) type = "oversized";
            else if ("string".equals(type)) payload = "value-" + number;
            else if (!"unsupported".equals(type)) {
                if (scalar == null || !scalar.matches("[-A-Za-z0-9+.]{1,32}"))
                    throw new IOException("Invalid scalar");
                payload = scalar;
            }
            index.write(key + "\t" + type + "\t" + payload + "\n");
            number++;
        } catch (IOException e) { throw new SAXException(e); }
    }

    private void resolveOffloadedValue() throws IOException {
        byte[] raw = new byte[(int) file.length()];
        try (InputStream in = new FileInputStream(file)) {
            int offset = 0;
            while (offset < raw.length) {
                int n = in.read(raw, offset, raw.length - offset);
                if (n < 0) break;
                offset += n;
            }
            if (offset != raw.length) return;
        }
        String text = new String(raw, StandardCharsets.UTF_8);
        if (!text.startsWith(LegacyPreferenceOffloader.SENTINEL_PREFIX)) return;
        String id = text.substring(LegacyPreferenceOffloader.SENTINEL_PREFIX.length());
        if (!id.equals(LegacyPreferenceOffloader.sha256Hex(key))) {
            throw new IOException("Mismatched offloaded preference pointer");
        }
        File kvVal = new File(privateKvDir, id + ".val");
        if (!kvVal.isFile()) {
            throw new IOException("Missing offloaded preference payload");
        }
        long payloadBytes = kvVal.length();
        if (payloadBytes > MAX_VALUE) {
            if (!file.delete()) throw new IOException("Cannot discard oversized temporary value");
            oversized = true;
            return;
        }
        writtenCharacters += payloadBytes;
        if (writtenCharacters > 256L * 1024 * 1024) {
            throw new IOException("Legacy preference snapshot exceeds temporary data limit");
        }
        byte[] buf = new byte[65536];
        try (InputStream in = new BufferedInputStream(new FileInputStream(kvVal), 65536);
             OutputStream out = new BufferedOutputStream(new FileOutputStream(file), 65536)) {
            int n;
            while ((n = in.read(buf)) >= 0) {
                out.write(buf, 0, n);
            }
        }
    }

    private static final class NulByteInPreferencesException extends IOException {
        NulByteInPreferencesException() {
            super("Unexpected NUL byte in preferences");
        }
    }

    private static final class GuardedInput extends FilterInputStream {
        private int previous = -1;
        private long bytes;
        GuardedInput(InputStream in) { super(in); }
        private void accept(int b) throws IOException {
            if (++bytes > MAX_SOURCE || (previous == '<' && b == '!'))
                throw new IOException("Unexpected markup or non-UTF-8 preferences");
            if (b == 0)
                throw new NulByteInPreferencesException();
            previous = b;
        }
        @Override public int read() throws IOException {
            int b = super.read();
            if (b >= 0) accept(b);
            return b;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            int n = super.read(b, off, len);
            for (int i = off; i < off + n; i++) accept(b[i] & 255);
            return n;
        }
    }
}
