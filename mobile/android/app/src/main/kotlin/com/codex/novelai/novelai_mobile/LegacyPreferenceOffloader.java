package com.codex.novelai.novelai_mobile;

import android.content.Context;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.xml.parsers.SAXParserFactory;
import org.xml.sax.*;
import org.xml.sax.helpers.DefaultHandler;

/**
 * Streams large string entries out of Android's FlutterSharedPreferences.xml into
 * per-key files under filesDir/private_kv BEFORE LegacySharedPreferencesPlugin
 * instantiates Android's SharedPreferencesImpl.
 *
 * Keeps memory bounded (~2 MiB) even for 100+ MiB legacy XML files so heavy users
 * never crash with java.lang.OutOfMemoryError during cold start, while leaving small
 * sentinel pointers in SharedPreferences so key enumeration and SharedPreferences.clear()
 * remain transparent.
 */
public final class LegacyPreferenceOffloader {
    public static final String SENTINEL_PREFIX = "__langbai_private_kv_v1__:";
    public static final int PRIORITY_THRESHOLD_BYTES = 16 * 1024;
    public static final int DEFAULT_THRESHOLD_BYTES = 64 * 1024;
    static final long FAST_SKIP_MAX_XML_BYTES = 64L * 1024;

    private static final String LIST_IDENTIFIER = "VGhpcyBpcyB0aGUgcHJlZml4IGZvciBhIGxpc3Qu";
    private static final String BIG_INTEGER_PREFIX = "VGhpcyBpcyB0aGUgcHJlZml4IGZvciBCaWdJbnRlZ2Vy";
    private static final String DOUBLE_PREFIX = "VGhpcyBpcyB0aGUgcHJlZml4IGZvciBEb3VibGUu";
    private static final String MARKER_NAME = ".offload-v1";
    private static final Object LOCK = new Object();
    private static final AtomicBoolean CRASH_LOGGER_INSTALLED = new AtomicBoolean(false);

    public static final Set<String> PRIORITY_KEYS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "agent_workspace_v1",
        "gen_params",
        "history_index_v2",
        "history_groups",
        "local_favorites_v1",
        "reference_preset_library_v1",
        "character_prompts_v1",
        "comic_project_v2",
        "comic_project_agent_backup_v1",
        "comic_run_v1",
        "japanese_comic_project_v1",
        "japanese_comic_project_backup_v1",
        "japanese_comic_run_v1",
        "comic_prompt_draft_japanese_v1",
        "comic_prompt_draft_convert_v1",
        "batch_redraw_project_v1",
        "batch_run_v1",
        "texttool_convert_history_v1",
        "texttool_reverse_history_v1",
        "app_settings",
        "online-gallery-favorites.v1",
        "artist_lab_popular_pool_v2",
        "artist_lab_online_cursor_pool_v3",
        "artist_ranking_count_cache_v1",
        "artist_identity_index_v1",
        "artist_lab_random_v1_favorites",
        "artist_lab_random_v1_results",
        "v5_artist_repair_v1_favorites",
        "v5_artist_repair_v1_results",
        "v5_artist_draw_v1_favorites",
        "v5_artist_draw_v1_results"
    )));

    public static final class OffloadResult {
        public final int offloadedCount;
        public final boolean skippedFastPath;
        public final boolean failed;

        OffloadResult(int offloadedCount, boolean skippedFastPath, boolean failed) {
            this.offloadedCount = offloadedCount;
            this.skippedFastPath = skippedFastPath;
            this.failed = failed;
        }
    }

    private LegacyPreferenceOffloader() {}

    public static void installCrashLogger(final File filesDir) {
        if (filesDir == null || !CRASH_LOGGER_INSTALLED.compareAndSet(false, true)) return;
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
            try {
                File out = new File(filesDir, "last-native-crash.txt");
                StringWriter sw = new StringWriter();
                PrintWriter pw = new PrintWriter(sw);
                SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
                fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
                pw.println("time=" + fmt.format(new Date()));
                pw.println("thread=" + (thread != null ? thread.getName() : "unknown"));
                if (throwable != null) {
                    pw.println("type=" + throwable.getClass().getName());
                    throwable.printStackTrace(pw);
                }
                pw.flush();
                String text = redactSecrets(sw.toString());
                if (text.length() > 32768) text = text.substring(0, 32768);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(text.getBytes(StandardCharsets.UTF_8));
                    fos.getFD().sync();
                }
            } catch (Throwable ignored) {
                // Never interfere with Android's default crash handler.
            } finally {
                if (previous != null) previous.uncaughtException(thread, throwable);
            }
        });
    }

    private static String redactSecrets(String raw) {
        if (raw == null) return "";
        return raw
            .replaceAll("(?i)(pst-[A-Za-z0-9_\\-]{8,}|sk-[A-Za-z0-9_\\-]{8,}|Bearer\\s+[A-Za-z0-9._\\-]{8,})", "[REDACTED]")
            .replaceAll("(?i)([?&](?:token|key|api_key|code|secret)=)[^&\\s]+", "$1[REDACTED]");
    }

    public static OffloadResult offloadIfNeeded(Context context) {
        if (context == null) return new OffloadResult(0, true, false);
        File sharedPrefsDir = new File(context.getApplicationInfo().dataDir, "shared_prefs");
        File privateKvDir = new File(context.getFilesDir(), "private_kv");
        File errorLog = new File(context.getFilesDir(), "last-storage-offload-error.txt");
        return offload(sharedPrefsDir, privateKvDir, errorLog);
    }

    public static OffloadResult offload(File sharedPrefsDir, File privateKvDir, File errorLogFile) {
        synchronized (LOCK) {
            File main = new File(sharedPrefsDir, "FlutterSharedPreferences.xml");
            File bak = new File(sharedPrefsDir, "FlutterSharedPreferences.xml.bak");
            File source = bak.exists() ? bak : main;
            File marker = new File(privateKvDir, MARKER_NAME);

            if (!source.isFile() || source.length() == 0L) {
                ensureMarker(privateKvDir, marker);
                return new OffloadResult(0, true, false);
            }
            if (!bak.exists() && source.length() < FAST_SKIP_MAX_XML_BYTES && marker.isFile()) {
                return new OffloadResult(0, true, false);
            }
            if (!privateKvDir.isDirectory() && !privateKvDir.mkdirs()) {
                writeError(errorLogFile, new IOException("Unable to create private_kv directory"));
                return new OffloadResult(0, false, true);
            }
            cleanupStaleTemps(privateKvDir);

            File xmlTmp = new File(sharedPrefsDir, "FlutterSharedPreferences.xml.offload.tmp");
            if (xmlTmp.exists()) xmlTmp.delete();

            try {
                OffloadResult strict = runOffloadPass(source, main, bak, privateKvDir, marker, xmlTmp, false);
                if (errorLogFile != null && errorLogFile.isFile()) errorLogFile.delete();
                return strict;
            } catch (SAXParseException parseError) {
                xmlTmp.delete();
                cleanupStaleTemps(privateKvDir);
                // Android's FastXmlSerializer can emit XML 1.0 illegal control bytes or
                // lone surrogate numeric character references (e.g. from pasted logs/prompts).
                // Retry once with a streaming XML 1.0 sanitizer so an isolated bad byte in a
                // huge preferences file never aborts offloading and triggers a boot OOM loop.
                try {
                    OffloadResult sanitized = runOffloadPass(source, main, bak, privateKvDir, marker, xmlTmp, true);
                    if (errorLogFile != null && errorLogFile.isFile()) errorLogFile.delete();
                    return sanitized;
                } catch (Throwable retryError) {
                    xmlTmp.delete();
                    cleanupStaleTemps(privateKvDir);
                    writeError(errorLogFile, retryError);
                    return new OffloadResult(0, false, true);
                }
            } catch (Throwable error) {
                xmlTmp.delete();
                cleanupStaleTemps(privateKvDir);
                writeError(errorLogFile, error);
                return new OffloadResult(0, false, true);
            }
        }
    }

    private static OffloadResult runOffloadPass(
            File source,
            File main,
            File bak,
            File privateKvDir,
            File marker,
            File xmlTmp,
            boolean sanitizeXml10) throws Exception {
        List<File[]> pendingCommits = new ArrayList<>();
        try {
            XMLReader reader = newSafeXmlReader();
            Handler handler;
            try (FileOutputStream xmlFos = new FileOutputStream(xmlTmp);
                 Writer xmlWriter = new BufferedWriter(
                     new OutputStreamWriter(xmlFos, StandardCharsets.UTF_8), 65536);
                 InputStream rawInput = new BufferedInputStream(new FileInputStream(source), 65536);
                 InputStream input = sanitizeXml10 ? new Xml10SanitizingInputStream(rawInput) : rawInput) {
                handler = new Handler(privateKvDir, xmlWriter, pendingCommits);
                reader.setContentHandler(handler);
                reader.setErrorHandler(handler);
                try {
                    reader.parse(new InputSource(input));
                } finally {
                    handler.closeActiveSpillQuietly();
                }
                if (!handler.rootSeen || handler.depth != 0) {
                    throw new IOException("Incomplete preferences XML");
                }
                xmlWriter.flush();
                xmlFos.getFD().sync();
            }

            if (handler.offloadedCount == 0 && !sanitizeXml10) {
                xmlTmp.delete();
                ensureMarker(privateKvDir, marker);
                return new OffloadResult(0, false, false);
            }

            validateSlimXml(xmlTmp, handler.topLevelEntryCount);

            // Commit every offloaded value file BEFORE swapping the slimmed XML so a crash
            // mid-commit never leaves a dangling sentinel pointing at a missing payload.
            for (File[] pair : pendingCommits) {
                replaceFile(pair[0], pair[1]);
            }
            replaceFile(xmlTmp, main);
            if (bak.exists()) {
                bak.delete();
            }
            ensureMarker(privateKvDir, marker);
            return new OffloadResult(handler.offloadedCount, false, false);
        } catch (Throwable error) {
            xmlTmp.delete();
            for (File[] pair : pendingCommits) {
                if (pair[0] != null && pair[0].exists()) pair[0].delete();
            }
            if (error instanceof Exception) throw (Exception) error;
            throw new IOException(String.valueOf(error), error);
        }
    }

    public static String sha256Hex(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(value.getBytes(StandardCharsets.UTF_8));
            char[] hex = new char[digest.length * 2];
            final char[] digits = "0123456789abcdef".toCharArray();
            for (int i = 0; i < digest.length; i++) {
                int v = digest[i] & 0xFF;
                hex[i * 2] = digits[v >>> 4];
                hex[i * 2 + 1] = digits[v & 0x0F];
            }
            return new String(hex);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static XMLReader newSafeXmlReader() throws Exception {
        SAXParserFactory factory = SAXParserFactory.newInstance();
        try {
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        } catch (Throwable ignored) {
            // Older Android Expat parsers may not expose Xerces features; EntityResolver below still blocks.
        }
        try {
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        } catch (Throwable ignored) {}
        XMLReader reader = factory.newSAXParser().getXMLReader();
        reader.setEntityResolver((publicId, systemId) -> {
            throw new SAXException("External entities are forbidden in preferences XML");
        });
        return reader;
    }

    private static void validateSlimXml(File xmlFile, int expectedEntries) throws Exception {
        XMLReader reader = newSafeXmlReader();
        final int[] counts = new int[3]; // [depth, rootSeen, entries]
        reader.setContentHandler(new DefaultHandler() {
            @Override public void startElement(String uri, String local, String qName, Attributes attrs)
                    throws SAXException {
                counts[0]++;
                if (counts[0] == 1) {
                    if (!"map".equals(qName) || counts[1] != 0) throw new SAXException("Invalid slim map");
                    counts[1] = 1;
                } else if (counts[0] == 2) {
                    counts[2]++;
                }
            }

            @Override public void endElement(String uri, String local, String qName) {
                counts[0]--;
            }
        });
        try (InputStream in = new BufferedInputStream(new FileInputStream(xmlFile), 16384)) {
            reader.parse(new InputSource(in));
        }
        if (counts[1] != 1 || counts[0] != 0 || counts[2] != expectedEntries) {
            throw new IOException("Slim preferences XML verification failed");
        }
    }

    private static void replaceFile(File src, File dst) throws IOException {
        if (src.renameTo(dst)) return;
        if (dst.exists() && !dst.delete()) {
            throw new IOException("Unable to replace existing file: " + dst.getName());
        }
        if (!src.renameTo(dst)) {
            throw new IOException("Unable to commit file: " + dst.getName());
        }
    }

    private static void ensureMarker(File privateKvDir, File marker) {
        try {
            if (!privateKvDir.isDirectory() && !privateKvDir.mkdirs()) return;
            if (!marker.isFile()) {
                try (FileOutputStream fos = new FileOutputStream(marker)) {
                    fos.write("1\n".getBytes(StandardCharsets.UTF_8));
                    fos.getFD().sync();
                }
            }
        } catch (Throwable ignored) {}
    }

    private static void cleanupStaleTemps(File privateKvDir) {
        File[] files = privateKvDir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isFile() && f.getName().endsWith(".offload.tmp")) {
                f.delete();
            }
        }
    }

    private static void writeError(File errorLogFile, Throwable error) {
        if (errorLogFile == null) return;
        try {
            File parent = errorLogFile.getParentFile();
            if (parent != null && !parent.isDirectory()) parent.mkdirs();
            String msg = error.getClass().getName() + ": " + String.valueOf(error.getMessage());
            try (FileOutputStream fos = new FileOutputStream(errorLogFile)) {
                fos.write(redactSecrets(msg).getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable ignored) {}
    }

    private static void writeEscaped(Writer out, String text, boolean attribute) throws IOException {
        for (int i = 0; i < text.length(); i++) {
            writeEscapedChar(out, text.charAt(i), attribute);
        }
    }

    private static void writeEscaped(Writer out, char[] ch, int off, int len, boolean attribute) throws IOException {
        for (int i = off, end = off + len; i < end; i++) {
            writeEscapedChar(out, ch[i], attribute);
        }
    }

    private static void writeEscapedChar(Writer out, char c, boolean attribute) throws IOException {
        switch (c) {
            case '&': out.write("&amp;"); break;
            case '<': out.write("&lt;"); break;
            case '>': out.write("&gt;"); break;
            case '"':
                if (attribute) out.write("&quot;");
                else out.write(c);
                break;
            case '\'':
                if (attribute) out.write("&apos;");
                else out.write(c);
                break;
            case '\r': out.write("&#13;"); break;
            case '\n':
                if (attribute) out.write("&#10;");
                else out.write(c);
                break;
            default:
                out.write(c);
                break;
        }
    }

    private static int utf8Length(char[] ch, int off, int len) {
        int count = 0;
        for (int i = off, end = off + len; i < end; i++) {
            char c = ch[i];
            if (c <= 0x7F) {
                count++;
            } else if (c <= 0x7FF) {
                count += 2;
            } else if (Character.isHighSurrogate(c)) {
                count += 4;
                if (i + 1 < end && Character.isLowSurrogate(ch[i + 1])) i++;
            } else if (Character.isLowSurrogate(c)) {
                // Counted when paired with preceding high surrogate across chunks.
            } else {
                count += 3;
            }
        }
        return count;
    }

    private static final class Handler extends DefaultHandler {
        private final File privateKvDir;
        private final Writer xmlOut;
        private final List<File[]> pendingCommits;

        int depth = 0;
        boolean rootSeen = false;
        int topLevelEntryCount = 0;
        int offloadedCount = 0;

        // State for active depth-2 element
        private String currentTag;
        private String currentNameAttr;
        private String currentDartKey;
        private String currentKeyId;
        private int currentThreshold;
        private boolean candidateSpill;
        private boolean neverSpill;
        private boolean streamingDirectlyToXml;
        private final StringBuilder buffer = new StringBuilder();
        private int bufferedUtf8Bytes = 0;

        private File activeValTmp;
        private FileOutputStream activeValFos;
        private Writer activeValWriter;

        private boolean inSet = false;
        private boolean inSetString = false;

        Handler(File privateKvDir, Writer xmlOut, List<File[]> pendingCommits) {
            this.privateKvDir = privateKvDir;
            this.xmlOut = xmlOut;
            this.pendingCommits = pendingCommits;
        }

        void closeActiveSpillQuietly() {
            if (activeValWriter != null) {
                try { activeValWriter.close(); } catch (Throwable ignored) {}
                activeValWriter = null;
            }
            if (activeValFos != null) {
                try { activeValFos.close(); } catch (Throwable ignored) {}
                activeValFos = null;
            }
            if (activeValTmp != null && activeValTmp.exists()) {
                activeValTmp.delete();
                activeValTmp = null;
            }
        }

        @Override public void startElement(String uri, String local, String tag, Attributes attrs)
                throws SAXException {
            depth++;
            try {
                if (depth == 1) {
                    if (!"map".equals(tag) || rootSeen) throw new SAXException("Invalid preferences root: " + tag);
                    rootSeen = true;
                    xmlOut.write("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n");
                    return;
                }
                if (depth == 2) {
                    topLevelEntryCount++;
                    currentTag = tag;
                    currentNameAttr = attrs.getValue("name");
                    buffer.setLength(0);
                    bufferedUtf8Bytes = 0;
                    candidateSpill = false;
                    neverSpill = false;
                    streamingDirectlyToXml = false;
                    inSet = false;
                    inSetString = false;

                    if ("string".equals(tag)) {
                        if (currentNameAttr != null && currentNameAttr.startsWith("flutter.")) {
                            currentDartKey = currentNameAttr.substring("flutter.".length());
                            if (!currentDartKey.isEmpty()) {
                                candidateSpill = true;
                                currentThreshold = PRIORITY_KEYS.contains(currentDartKey)
                                    ? PRIORITY_THRESHOLD_BYTES
                                    : DEFAULT_THRESHOLD_BYTES;
                                return;
                            }
                        }
                        // Non-flutter or empty-name string: stream directly to slim XML verbatim.
                        streamingDirectlyToXml = true;
                        writeOpenTag(tag, attrs, false);
                    } else if ("set".equals(tag)) {
                        inSet = true;
                        writeOpenTag(tag, attrs, false);
                        xmlOut.write('\n');
                    } else if ("int".equals(tag) || "long".equals(tag) || "float".equals(tag)
                            || "double".equals(tag) || "boolean".equals(tag) || "null".equals(tag)) {
                        writeOpenTag(tag, attrs, true);
                        xmlOut.write('\n');
                    } else {
                        throw new SAXException("Unsupported preference tag: " + tag);
                    }
                    return;
                }
                if (depth == 3 && inSet && "string".equals(tag)) {
                    inSetString = true;
                    xmlOut.write("        <string>");
                    return;
                }
                throw new SAXException("Unexpected nested preference tag: " + tag + " at depth " + depth);
            } catch (IOException e) {
                throw new SAXException(e);
            }
        }

        @Override public void characters(char[] ch, int start, int length) throws SAXException {
            if (length <= 0) return;
            try {
                if (depth == 3 && inSetString) {
                    writeEscaped(xmlOut, ch, start, length, false);
                    return;
                }
                if (depth != 2 || !"string".equals(currentTag)) return;

                if (activeValWriter != null) {
                    activeValWriter.write(ch, start, length);
                    return;
                }
                if (streamingDirectlyToXml) {
                    writeEscaped(xmlOut, ch, start, length, false);
                    return;
                }
                if (!candidateSpill) return;

                buffer.append(ch, start, length);
                bufferedUtf8Bytes += utf8Length(ch, start, length);

                if (!neverSpill && buffer.length() >= 48) {
                    if (hasProtectedPrefix(buffer)) {
                        neverSpill = true;
                        flushBufferToDirectXml();
                        return;
                    }
                }
                if (!neverSpill && bufferedUtf8Bytes >= currentThreshold) {
                    if (hasProtectedPrefix(buffer)) {
                        neverSpill = true;
                        flushBufferToDirectXml();
                        return;
                    }
                    beginSpill();
                }
            } catch (IOException e) {
                throw new SAXException(e);
            }
        }

        @Override public void endElement(String uri, String local, String tag) throws SAXException {
            try {
                if (depth == 3 && inSetString) {
                    inSetString = false;
                    xmlOut.write("</string>\n");
                } else if (depth == 2) {
                    if ("string".equals(currentTag)) {
                        if (activeValWriter != null) {
                            finishSpill();
                        } else if (streamingDirectlyToXml) {
                            xmlOut.write("</string>\n");
                        } else if (candidateSpill) {
                            xmlOut.write("    <string name=\"");
                            writeEscaped(xmlOut, currentNameAttr, true);
                            xmlOut.write("\">");
                            writeEscaped(xmlOut, buffer.toString(), false);
                            xmlOut.write("</string>\n");
                        }
                    } else if ("set".equals(currentTag)) {
                        inSet = false;
                        xmlOut.write("    </set>\n");
                    }
                    buffer.setLength(0);
                    bufferedUtf8Bytes = 0;
                    currentTag = null;
                    currentNameAttr = null;
                    currentDartKey = null;
                    currentKeyId = null;
                    candidateSpill = false;
                    neverSpill = false;
                    streamingDirectlyToXml = false;
                } else if (depth == 1) {
                    xmlOut.write("</map>\n");
                }
            } catch (IOException e) {
                throw new SAXException(e);
            } finally {
                depth--;
            }
        }

        private boolean hasProtectedPrefix(CharSequence seq) {
            return startsWith(seq, LIST_IDENTIFIER)
                || startsWith(seq, BIG_INTEGER_PREFIX)
                || startsWith(seq, DOUBLE_PREFIX)
                || (seq.length() == SENTINEL_PREFIX.length() + 64 && startsWith(seq, SENTINEL_PREFIX));
        }

        private static boolean startsWith(CharSequence seq, String prefix) {
            if (seq.length() < prefix.length()) return false;
            for (int i = 0; i < prefix.length(); i++) {
                if (seq.charAt(i) != prefix.charAt(i)) return false;
            }
            return true;
        }

        private void flushBufferToDirectXml() throws IOException {
            streamingDirectlyToXml = true;
            xmlOut.write("    <string name=\"");
            writeEscaped(xmlOut, currentNameAttr, true);
            xmlOut.write("\">");
            writeEscaped(xmlOut, buffer.toString(), false);
            buffer.setLength(0);
            bufferedUtf8Bytes = 0;
        }

        private void beginSpill() throws IOException {
            currentKeyId = sha256Hex(currentDartKey);
            activeValTmp = new File(privateKvDir, currentKeyId + ".val.offload.tmp");
            activeValFos = new FileOutputStream(activeValTmp);
            activeValWriter = new BufferedWriter(
                new OutputStreamWriter(activeValFos, StandardCharsets.UTF_8), 65536);
            activeValWriter.write(buffer.toString());
            buffer.setLength(0);
            bufferedUtf8Bytes = 0;
        }

        private void finishSpill() throws IOException {
            activeValWriter.flush();
            activeValFos.getFD().sync();
            activeValWriter.close();
            activeValWriter = null;
            activeValFos = null;

            File valTmp = activeValTmp;
            activeValTmp = null;
            if (!valTmp.isFile() || valTmp.length() <= 0L) {
                throw new IOException("Empty offloaded payload for key");
            }

            File keyTmp = new File(privateKvDir, currentKeyId + ".key.offload.tmp");
            try (FileOutputStream keyFos = new FileOutputStream(keyTmp)) {
                keyFos.write(currentDartKey.getBytes(StandardCharsets.UTF_8));
                keyFos.getFD().sync();
            }

            pendingCommits.add(new File[]{ keyTmp, new File(privateKvDir, currentKeyId + ".key") });
            pendingCommits.add(new File[]{ valTmp, new File(privateKvDir, currentKeyId + ".val") });

            xmlOut.write("    <string name=\"");
            writeEscaped(xmlOut, currentNameAttr, true);
            xmlOut.write("\">");
            xmlOut.write(SENTINEL_PREFIX);
            xmlOut.write(currentKeyId);
            xmlOut.write("</string>\n");
            offloadedCount++;
        }

        private void writeOpenTag(String tag, Attributes attrs, boolean selfClosing) throws IOException {
            xmlOut.write("    <");
            xmlOut.write(tag);
            for (int i = 0; i < attrs.getLength(); i++) {
                xmlOut.write(' ');
                xmlOut.write(attrs.getQName(i));
                xmlOut.write("=\"");
                writeEscaped(xmlOut, attrs.getValue(i), true);
                xmlOut.write('"');
            }
            xmlOut.write(selfClosing ? " />" : ">");
        }
    }

    /**
     * O(1)-memory streaming filter used ONLY as a fallback when strict XML 1.0
     * parsing fails. Replaces XML 1.0 illegal C0 control bytes and illegal numeric
     * character references (e.g. &#0;..&#31; except tab/LF/CR, or lone surrogates
     * &#55296;..&#57343;) with space (0x20) while leaving all valid UTF-8, entities
     * and markup untouched.
     */
    static final class Xml10SanitizingInputStream extends InputStream {
        private final PushbackInputStream in;

        Xml10SanitizingInputStream(InputStream in) {
            this.in = new PushbackInputStream(in, 24);
        }

        private static boolean isIllegalRawByte(int b) {
            return b >= 0 && b < 0x20 && b != 0x09 && b != 0x0A && b != 0x0D;
        }

        private static boolean isIllegalXml10CodePoint(long cp) {
            return cp <= 0L
                || (cp < 0x20L && cp != 0x09L && cp != 0x0AL && cp != 0x0DL)
                || (cp >= 0xD800L && cp <= 0xDFFFL)
                || cp == 0xFFFEL
                || cp == 0xFFFFL
                || cp > 0x10FFFFL;
        }

        @Override public int read() throws IOException {
            int b = in.read();
            if (b < 0) return -1;
            if (isIllegalRawByte(b)) return 0x20;
            // Sanitize UTF-8 encoded lone surrogates (ED A0 80 .. ED BF BF,
            // i.e. U+D800..U+DFFF) and XML 1.0 non-characters U+FFFE / U+FFFF
            // (EF BF BE / EF BF BF) emitted by legacy Android serializers.
            if (b == 0xED) {
                int b2 = in.read();
                if (b2 < 0) return b;
                if ((b2 & 0xE0) == 0xA0) {
                    int b3 = in.read();
                    if (b3 < 0) {
                        in.unread(b2);
                        return b;
                    }
                    if ((b3 & 0xC0) == 0x80) {
                        return 0x20;
                    }
                    in.unread(b3);
                }
                in.unread(b2);
                return b;
            }
            if (b == 0xEF) {
                int b2 = in.read();
                if (b2 < 0) return b;
                if (b2 == 0xBF) {
                    int b3 = in.read();
                    if (b3 < 0) {
                        in.unread(b2);
                        return b;
                    }
                    if (b3 == 0xBE || b3 == 0xBF) {
                        return 0x20;
                    }
                    in.unread(b3);
                }
                in.unread(b2);
                return b;
            }
            if (b != '&') return b;

            int next = in.read();
            if (next < 0) return '&';
            if (next != '#') {
                in.unread(next);
                return '&';
            }

            // Read candidate numeric character reference &#...; (up to 16 chars after &#).
            byte[] buf = new byte[18];
            int len = 0;
            buf[len++] = '#';
            boolean hex = false;
            boolean endedWithSemi = false;
            int digitCount = 0;
            long cp = 0L;
            boolean validDigits = true;

            while (len < buf.length) {
                int c = in.read();
                if (c < 0) break;
                buf[len++] = (byte) c;
                if (c == ';') {
                    endedWithSemi = true;
                    break;
                }
                if (len == 2 && (c == 'x' || c == 'X')) {
                    hex = true;
                    continue;
                }
                int digit = -1;
                if (c >= '0' && c <= '9') digit = c - '0';
                else if (hex && c >= 'a' && c <= 'f') digit = 10 + (c - 'a');
                else if (hex && c >= 'A' && c <= 'F') digit = 10 + (c - 'A');
                if (digit < 0) {
                    validDigits = false;
                    break;
                }
                digitCount++;
                if (cp <= 0x110000L) {
                    cp = cp * (hex ? 16L : 10L) + digit;
                }
            }

            if (endedWithSemi && validDigits && digitCount > 0 && isIllegalXml10CodePoint(cp)) {
                return 0x20;
            }

            in.unread(buf, 0, len);
            return '&';
        }

        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (len <= 0) return 0;
            int first = read();
            if (first < 0) return -1;
            b[off] = (byte) first;
            int count = 1;
            while (count < len) {
                int next = read();
                if (next < 0) break;
                b[off + count++] = (byte) next;
            }
            return count;
        }

        @Override public void close() throws IOException {
            in.close();
        }
    }
}
