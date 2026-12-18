package com.codex.novelai.novelai_mobile

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.charset.StandardCharsets

class LegacyPreferenceOffloaderTest {
    @get:Rule
    val temp = TemporaryFolder()

    @Test
    fun offloadsLargeManagedAndUnknownKeysWhilePreservingAllSmallAndTypedEntries() {
        val sharedPrefs = temp.newFolder("shared_prefs")
        val privateKv = temp.newFolder("private_kv")
        val errorLog = File(temp.root, "offload-error.txt")

        // 256 KiB history JSON with CJK, XML entities and surrogate-pair emoji
        val emojiChunk = "画风测试 & <tag> \"quoted\" 'single' 🎨✨\r\n"
        val bigHistory = "[" + (1..4500).joinToString(",") { "{\"id\":\"h$it\",\"prompt\":\"$emojiChunk\"}" } + "]"
        val bigUnknown = "U".repeat(70 * 1024)
        val encodedList = "VGhpcyBpcyB0aGUgcHJlZml4IGZvciBhIGxpc3Qu!" + "[" + (1..600).joinToString(",") { "\"item_$it\"" } + "]"
        val encodedDouble = "VGhpcyBpcyB0aGUgcHJlZml4IGZvciBEb3VibGUu3.14159"

        val xml = buildString {
            append("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n")
            append("<map>\n")
            append("    <string name=\"flutter.history_index_v2\">")
            append(xmlEscape(bigHistory))
            append("</string>\n")
            append("    <string name=\"flutter.legacy_giant_unknown\">$bigUnknown</string>\n")
            append("    <string name=\"flutter.small_note\">hello &amp; &lt;world&gt;</string>\n")
            append("    <string name=\"flutter.mobile_navigation_order_v1\">")
            append(xmlEscape(encodedList))
            append("</string>\n")
            append("    <string name=\"flutter.some_double\">$encodedDouble</string>\n")
            append("    <string name=\"third_party_non_flutter\">keep-me-verbatim</string>\n")
            append("    <boolean name=\"flutter.network_onboarding_seen\" value=\"true\" />\n")
            append("    <int name=\"flutter.preset_page_size\" value=\"24\" />\n")
            append("    <long name=\"flutter.last_ts\" value=\"1797150000000\" />\n")
            append("    <float name=\"flutter.scale\" value=\"1.25\" />\n")
            append("    <set name=\"native_set\">\n")
            append("        <string>alpha &amp; beta</string>\n")
            append("        <string>gamma</string>\n")
            append("    </set>\n")
            append("</map>\n")
        }

        val xmlFile = File(sharedPrefs, "FlutterSharedPreferences.xml")
        xmlFile.writeText(xml, StandardCharsets.UTF_8)
        val originalSize = xmlFile.length()
        assertTrue("Original XML should exceed 256 KiB", originalSize > 256 * 1024)

        val result = LegacyPreferenceOffloader.offload(sharedPrefs, privateKv, errorLog)
        assertFalse(result.failed)
        assertFalse(result.skippedFastPath)
        assertEquals(2, result.offloadedCount)
        assertFalse(errorLog.exists())

        // Slim XML must shrink dramatically and contain exact sentinels
        assertTrue("Slim XML should be well under 32 KiB", xmlFile.length() < 32 * 1024)
        val slim = xmlFile.readText(StandardCharsets.UTF_8)
        val historyId = LegacyPreferenceOffloader.sha256Hex("history_index_v2")
        val unknownId = LegacyPreferenceOffloader.sha256Hex("legacy_giant_unknown")
        assertTrue(slim.contains("<string name=\"flutter.history_index_v2\">${LegacyPreferenceOffloader.SENTINEL_PREFIX}$historyId</string>"))
        assertTrue(slim.contains("<string name=\"flutter.legacy_giant_unknown\">${LegacyPreferenceOffloader.SENTINEL_PREFIX}$unknownId</string>"))
        assertTrue(slim.contains("<string name=\"flutter.small_note\">hello &amp; &lt;world&gt;</string>"))
        assertTrue(slim.contains("<string name=\"third_party_non_flutter\">keep-me-verbatim</string>"))
        assertTrue(slim.contains("<boolean name=\"flutter.network_onboarding_seen\" value=\"true\" />"))
        assertTrue(slim.contains("<int name=\"flutter.preset_page_size\" value=\"24\" />"))
        assertTrue(slim.contains("<long name=\"flutter.last_ts\" value=\"1797150000000\" />"))
        assertTrue(slim.contains("<float name=\"flutter.scale\" value=\"1.25\" />"))
        assertTrue(slim.contains("<set name=\"native_set\">"))
        assertTrue(slim.contains("<string>alpha &amp; beta</string>"))

        // Offloaded payload files must match original unescaped strings byte-for-byte
        assertEquals(bigHistory, File(privateKv, "$historyId.val").readText(StandardCharsets.UTF_8))
        assertEquals("history_index_v2", File(privateKv, "$historyId.key").readText(StandardCharsets.UTF_8))
        assertEquals(bigUnknown, File(privateKv, "$unknownId.val").readText(StandardCharsets.UTF_8))
        assertEquals("legacy_giant_unknown", File(privateKv, "$unknownId.key").readText(StandardCharsets.UTF_8))

        // Second run must take the fast path and stay completely idempotent
        val second = LegacyPreferenceOffloader.offload(sharedPrefs, privateKv, errorLog)
        assertFalse(second.failed)
        assertTrue(second.skippedFastPath)
        assertEquals(0, second.offloadedCount)

        // BackupPreferenceSnapshot must dereference the sentinel transparently
        val stage = temp.newFolder("backup_stage")
        BackupPreferenceSnapshot.write(sharedPrefs, privateKv, stage)
        val indexRows = File(stage, "index.tsv").readLines(StandardCharsets.UTF_8)
            .map { it.split('\t') }
            .associateBy { it[0] }
        val historyRow = indexRows["history_index_v2"]!!
        assertEquals("string", historyRow[1])
        assertEquals(bigHistory, File(stage, historyRow[2]).readText(StandardCharsets.UTF_8))
    }

    @Test
    fun respectsBakJournalPriorityAndDeletesBakAfterCommit() {
        val sharedPrefs = temp.newFolder("shared_prefs_bak")
        val privateKv = temp.newFolder("private_kv_bak")
        val errorLog = File(temp.root, "offload-bak-error.txt")

        val bigSettings = "{\"theme\":\"dark\",\"pad\":\"" + "x".repeat(20 * 1024) + "\"}"
        File(sharedPrefs, "FlutterSharedPreferences.xml").writeText(
            "<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"flutter.app_settings\">{\"stale\":true}</string></map>",
            StandardCharsets.UTF_8,
        )
        val bakFile = File(sharedPrefs, "FlutterSharedPreferences.xml.bak")
        bakFile.writeText(
            "<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"flutter.app_settings\">${xmlEscape(bigSettings)}</string></map>",
            StandardCharsets.UTF_8,
        )

        val result = LegacyPreferenceOffloader.offload(sharedPrefs, privateKv, errorLog)
        assertFalse(result.failed)
        assertEquals(1, result.offloadedCount)
        assertFalse("Authoritative .bak should be removed after committing slim XML", bakFile.exists())

        val settingsId = LegacyPreferenceOffloader.sha256Hex("app_settings")
        assertEquals(bigSettings, File(privateKv, "$settingsId.val").readText(StandardCharsets.UTF_8))
    }

    @Test
    fun corruptXmlLeavesOriginalUntouchedAndCleansTemps() {
        val sharedPrefs = temp.newFolder("shared_prefs_corrupt")
        val privateKv = temp.newFolder("private_kv_corrupt")
        val errorLog = File(temp.root, "offload-corrupt-error.txt")

        val broken = "<?xml version='1.0' encoding='utf-8'?><map><string name=\"flutter.history_index_v2\">" + "a".repeat(24 * 1024)
        val xmlFile = File(sharedPrefs, "FlutterSharedPreferences.xml")
        xmlFile.writeText(broken, StandardCharsets.UTF_8)

        val result = LegacyPreferenceOffloader.offload(sharedPrefs, privateKv, errorLog)
        assertTrue(result.failed)
        assertEquals(broken, xmlFile.readText(StandardCharsets.UTF_8))
        assertTrue(errorLog.isFile)
        assertTrue(privateKv.listFiles().orEmpty().none { it.name.endsWith(".offload.tmp") })
        assertFalse(File(sharedPrefs, "FlutterSharedPreferences.xml.offload.tmp").exists())
    }

    @Test
    fun sanitizesIllegalXml10ControlCharsAndLoneSurrogatesOnFallbackAndOffloads() {
        val sharedPrefs = temp.newFolder("shared_prefs_ctrl")
        val privateKv = temp.newFolder("private_kv_ctrl")
        val errorLog = File(temp.root, "offload-ctrl-error.txt")

        val pad = "测试画风提示词".repeat(1200) // > 20 KiB UTF-8
        // Include raw illegal XML 1.0 control bytes (0x00, 0x0B, 0x1B), illegal numeric ref &#11;,
        // lone surrogate ref &#55357;, valid numeric ref &#10;, and a <double> entry.
        val rawXml = "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n" +
            "<map>\n" +
            "    <string name=\"flutter.artist_lab_random_v1_results\">" +
            "head\u0000\u000B\u001B&#11;&#55357;&#10;mid$pad" +
            "</string>\n" +
            "    <double name=\"native_double\" value=\"2.5\" />\n" +
            "</map>\n"

        val xmlFile = File(sharedPrefs, "FlutterSharedPreferences.xml")
        xmlFile.writeBytes(rawXml.toByteArray(StandardCharsets.UTF_8))

        val result = LegacyPreferenceOffloader.offload(sharedPrefs, privateKv, errorLog)
        assertFalse("Sanitizing fallback should succeed instead of failing offload", result.failed)
        assertEquals(1, result.offloadedCount)
        assertFalse(errorLog.exists())

        val slim = xmlFile.readText(StandardCharsets.UTF_8)
        val id = LegacyPreferenceOffloader.sha256Hex("artist_lab_random_v1_results")
        assertTrue(slim.contains("<string name=\"flutter.artist_lab_random_v1_results\">${LegacyPreferenceOffloader.SENTINEL_PREFIX}$id</string>"))
        assertTrue(slim.contains("<double name=\"native_double\" value=\"2.5\" />"))

        val offloaded = File(privateKv, "$id.val").readText(StandardCharsets.UTF_8)
        assertTrue(offloaded.startsWith("head     \nmid"))
        assertTrue(offloaded.contains(pad))
    }

    @Test
    fun sanitizesUtf8LoneSurrogatesAndNonCharactersInOffloaderAndBackupSnapshot() {
        val sharedPrefs = temp.newFolder("shared_prefs_surrogate")
        val privateKv = temp.newFolder("private_kv_surrogate")
        val snapshotStage = temp.newFolder("snapshot_stage")
        val errorLog = File(temp.root, "offload-surrogate-error.txt")

        val pad = "测试画风提示词".repeat(1200) // > 20 KiB UTF-8
        val prefixBytes = ("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n" +
            "<map>\n" +
            "    <string name=\"flutter.artist_lab_random_v1_results\">head").toByteArray(StandardCharsets.UTF_8)
        // Raw CESU-8 / UTF-8 lone surrogate U+D800 (ED A0 80) + U+FFFE (EF BF BE) + NUL (00)
        val badBytes = byteArrayOf(
            0xED.toByte(), 0xA0.toByte(), 0x80.toByte(),
            0xEF.toByte(), 0xBF.toByte(), 0xBE.toByte(),
            0x00.toByte(),
        )
        val suffixBytes = ("tail$pad</string>\n" +
            "    <double name=\"flutter.weight_ratio\" value=\"0.75\" />\n" +
            "</map>\n").toByteArray(StandardCharsets.UTF_8)

        val xmlFile = File(sharedPrefs, "FlutterSharedPreferences.xml")
        xmlFile.writeBytes(prefixBytes + badBytes + suffixBytes)

        // First verify read-only BackupPreferenceSnapshot handles both the illegal bytes and <double>.
        BackupPreferenceSnapshot.write(sharedPrefs, privateKv, snapshotStage)
        val indexText = File(snapshotStage, "index.tsv").readText(StandardCharsets.UTF_8)
        assertTrue(indexText.contains("artist_lab_random_v1_results\tstring\tvalue-0"))
        assertTrue(indexText.contains("weight_ratio\tdouble\t0.75"))
        val snapVal = File(snapshotStage, "value-0").readText(StandardCharsets.UTF_8)
        assertTrue(snapVal.startsWith("head   tail"))

        // Next verify LegacyPreferenceOffloader also offloads the same file cleanly.
        val result = LegacyPreferenceOffloader.offload(sharedPrefs, privateKv, errorLog)
        assertFalse(result.failed)
        assertEquals(1, result.offloadedCount)
        assertFalse(errorLog.exists())
        val id = LegacyPreferenceOffloader.sha256Hex("artist_lab_random_v1_results")
        val offloaded = File(privateKv, "$id.val").readText(StandardCharsets.UTF_8)
        assertTrue(offloaded.startsWith("head   tail"))
        assertTrue(offloaded.contains(pad))
    }

    @Test
    fun backupSnapshotStillRejectsDoctypeEvenWithIllegalBytesPresent() {
        val sharedPrefs = temp.newFolder("shared_prefs_xxe")
        val snapshotStage = temp.newFolder("snapshot_stage_xxe")
        val xmlFile = File(sharedPrefs, "FlutterSharedPreferences.xml")
        xmlFile.writeBytes(
            ("<?xml version='1.0' encoding='utf-8'?>\n" +
                "<!DOCTYPE map [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>\n" +
                "<map><string name=\"flutter.a\">\u0000&xxe;</string></map>\n")
                .toByteArray(StandardCharsets.UTF_8)
        )
        var failed = false
        try {
            BackupPreferenceSnapshot.write(sharedPrefs, null, snapshotStage)
        } catch (_: Exception) {
            failed = true
        }
        assertTrue("DOCTYPE/XXE must remain strictly rejected", failed)
    }

    private fun xmlEscape(text: String): String = text
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")
        .replace("\r", "&#13;")
}
