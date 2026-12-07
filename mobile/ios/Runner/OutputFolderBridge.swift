import Flutter
import UIKit
import UniformTypeIdentifiers
import Foundation
import Darwin

// Actual document-picker grants, not arbitrary path permission. Bookmarks stay
// in this app's defaults; resolved grants live until this bridge/process ends so
// existing history FileImage readers can still read their real output paths.
// Coordinated native read/write is available for external provider operations.
final class OutputFolderBridge: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
  private let key = "langbai.output-folder.bookmarks.v1"
  private let channel: FlutterMethodChannel
  private weak var controller: FlutterViewController?
  private var pending: FlutterResult?
  private var records: [[String: Any]] = []
  private var grants: [String: URL] = [:]
  private var failures: [String: String] = [:]
  private let worker = DispatchQueue(label: "langbai.output-folder.io")

  init(controller: FlutterViewController) {
    self.controller = controller
    channel = FlutterMethodChannel(name: "langbai.novelai/output_folder", binaryMessenger: controller.binaryMessenger)
    super.init()
    records = Array((UserDefaults.standard.array(forKey: key) as? [[String: Any]] ?? []).prefix(32))
    let beforeCount = records.count
    records.removeAll { row in
      guard let root = row["path"] as? String else { return false }
      return self.canonicalAppURL(root) != nil
    }
    if records.count != beforeCount {
      UserDefaults.standard.set(records, forKey: key)
    }
    for record in records { restore(record) }
    channel.setMethodCallHandler { [weak self] call, result in
      guard let self = self else { result(FlutterError(code: "output_folder", message: "Folder bridge unavailable", details: nil)); return }
      switch call.method {
      case "pick": self.pick(result)
      case "status": result(self.status())
      case "write": self.write(call.arguments, result)
      case "read": self.read(call.arguments, result)
      case "probe": self.read(call.arguments, result, probeOnly: true)
      case "findConvertedWebp": self.findConvertedWebp(call.arguments, result)
      case "describe", "copyForRename", "deleteFile": self.mutate(call.method, call.arguments, result)
      default: result(FlutterMethodNotImplemented)
      }
    }
  }

  deinit { for url in grants.values { url.stopAccessingSecurityScopedResource() } }

  private func restore(_ record: [String: Any]) {
    guard let root = record["path"] as? String, let data = record["bookmark"] as? Data else { return }
    // App-owned sandbox directories do not require an external security-scoped
    // bookmark; skip restoring legacy self-sandbox entries so container restarts
    // cannot poison local Documents/images access with an expired bookmark.
    if canonicalAppURL(root) != nil { return }
    do {
      var stale = false
      let url = try URL(resolvingBookmarkData: data, options: .withoutUI, relativeTo: nil, bookmarkDataIsStale: &stale)
      guard url.isFileURL, url.startAccessingSecurityScopedResource() else { throw problem("Directory permission is unavailable; choose the folder again") }
      // A moved provider root needs an explicit re-selection/reconciliation.
      // Never silently relabel historical paths as a different directory.
      guard sameLogicalSpelling(url.standardizedFileURL.path, root) || sameLogicalSpelling(root, url.standardizedFileURL.path) else {
        url.stopAccessingSecurityScopedResource()
        throw problem("Directory moved; choose it again before using its previous history paths")
      }
      grants[root] = url
      if stale, let refreshed = try? url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil),
         let index = records.firstIndex(where: { $0["path"] as? String == root }) {
        records[index]["bookmark"] = refreshed
        UserDefaults.standard.set(records, forKey: key)
      }
    } catch { failures[root] = "Directory permission is unavailable or the folder moved; choose it again" }
  }

  private func status() -> [[String: Any]] {
    records.compactMap { row in
      guard let root = row["path"] as? String else { return nil }
      return ["path": root, "available": grants[root] != nil, "bookmarkSaved": row["bookmark"] is Data,
              "message": failures[root] ?? ""]
    }
  }

  private func pick(_ result: @escaping FlutterResult) {
    guard pending == nil, let controller = controller, controller.presentedViewController == nil else {
      result(FlutterError(code: "output_folder_busy", message: "Finish the current native dialog first", details: nil)); return
    }
    guard #available(iOS 13.0, *) else {
      result(FlutterError(code: "output_folder_version", message: "Directory selection requires iOS 13 or newer", details: nil)); return
    }
    pending = result
    // Hand keyboard ownership to Files rather than leaving a Flutter editor
    // active behind the native controller. Never change system keyboard defaults.
    controller.view.endEditing(true)
    let picker: UIDocumentPickerViewController
    if #available(iOS 14.0, *) {
      picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
    } else {
      picker = UIDocumentPickerViewController(documentTypes: ["public.folder"], in: .open)
    }
    picker.delegate = self
    picker.allowsMultipleSelection = false
    // On a phone an adaptive sheet leaves the presenting Flutter settings
    // hierarchy under Files, even while its inline editor and keyboard are open.
    // Present only the system picker to accessibility; retain iPad adaptation.
    if controller.traitCollection.userInterfaceIdiom == .phone {
      picker.modalPresentationStyle = .fullScreen
    }
    picker.presentationController?.delegate = self
    controller.present(picker, animated: true) {
      picker.presentationController?.delegate = self
    }
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(nil) }
  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish(nil) }
  private func finish(_ value: Any?) { let result = pending; pending = nil; result?(value) }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    guard let url = urls.first, url.isFileURL else {
      finish(FlutterError(code: "output_folder_permission", message: "The folder did not grant access", details: nil)); return
    }
    let scoped = url.startAccessingSecurityScopedResource()
    let root = url.standardizedFileURL.path
    let isAppOwned = canonicalAppURL(root) != nil
    guard scoped || isAppOwned else {
      finish(FlutterError(code: "output_folder_permission", message: "The folder did not grant access", details: nil)); return
    }
    do {
      guard try url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true else { throw problem("Selection is not a directory") }
      // If the user picked a folder inside this app's own sandbox container,
      // avoid persisting an external security-scoped bookmark that can expire
      // across restarts or sideload container updates.
      if isAppOwned {
        if scoped { url.stopAccessingSecurityScopedResource() }
        let beforeCount = records.count
        records.removeAll { row in
          guard let savedRoot = row["path"] as? String else { return false }
          return self.pathsEqualOnAPFS(savedRoot, root)
        }
        if records.count != beforeCount {
          UserDefaults.standard.set(records, forKey: key)
        }
        for (existingRoot, existingURL) in grants where pathsEqualOnAPFS(existingRoot, root) {
          existingURL.stopAccessingSecurityScopedResource()
          grants.removeValue(forKey: existingRoot)
        }
        for existingRoot in Array(failures.keys) where pathsEqualOnAPFS(existingRoot, root) {
          failures.removeValue(forKey: existingRoot)
        }
        finish(["path": root, "bookmarkSaved": true, "available": true])
        return
      }
      let data = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
      if let index = records.firstIndex(where: { $0["path"] as? String == root }) { records[index] = ["path": root, "bookmark": data] }
      else {
        guard records.count < 32 else { throw problem("Too many remembered output folders; existing history grants were not removed") }
        records.append(["path": root, "bookmark": data])
      }
      grants[root]?.stopAccessingSecurityScopedResource()
      grants[root] = url
      failures.removeValue(forKey: root)
      UserDefaults.standard.set(records, forKey: key)
      finish(["path": root, "bookmarkSaved": true, "available": true])
    } catch {
      if scoped { url.stopAccessingSecurityScopedResource() }
      finish(FlutterError(code: "output_folder_permission", message: "Unable to remember this output folder", details: nil))
    }
  }

  private func problem(_ message: String) -> NSError { NSError(domain: "LangbaiOutputFolder", code: 1, userInfo: [NSLocalizedDescriptionKey: message]) }
  private func component(_ value: String) -> Bool {
    !value.isEmpty && value != "." && value != ".." && value.utf8.count <= 240 &&
      value.rangeOfCharacter(from: CharacterSet(charactersIn: "/\\\0").union(.controlCharacters)) == nil
  }
  private func stripPrivateSystemPrefix(_ path: String) -> String {
    if path.hasPrefix("/private/var/") || path.hasPrefix("/private/tmp/") {
      return String(path.dropFirst("/private".count))
    }
    return path
  }

  private func sameLogicalSpelling(_ standardizedPath: String, _ raw: String) -> Bool {
    if standardizedPath == raw { return true }
    // On physical iOS, Foundation's URL.standardizedFileURL strips leading
    // "/private" from existing paths under system aliases (/var, /tmp).
    if (raw.hasPrefix("/private/var/") || raw.hasPrefix("/private/tmp/")),
       standardizedPath == String(raw.dropFirst("/private".count)) {
      return true
    }
    return false
  }

  private func isWellFormedAbsolutePath(_ raw: String) -> Bool {
    raw.hasPrefix("/") && !raw.contains("\\") &&
      raw.rangeOfCharacter(from: .controlCharacters) == nil &&
      !raw.dropFirst().split(separator: "/", omittingEmptySubsequences: false)
        .contains(where: { $0.isEmpty || $0 == "." || $0 == ".." })
  }

  private func beneath(_ url: URL, _ root: URL) -> Bool {
    let base = stripPrivateSystemPrefix(root.standardizedFileURL.path)
    let target = stripPrivateSystemPrefix(url.standardizedFileURL.path)
    return target.hasPrefix(base + "/") ||
      target.precomposedStringWithCanonicalMapping.lowercased()
        .hasPrefix(base.precomposedStringWithCanonicalMapping.lowercased() + "/")
  }

  private func pathsEqualOnAPFS(_ a: String, _ b: String) -> Bool {
    stripPrivateSystemPrefix(a).precomposedStringWithCanonicalMapping.lowercased() ==
      stripPrivateSystemPrefix(b).precomposedStringWithCanonicalMapping.lowercased()
  }

  private func matchingRootSpelling(for path: String, base: URL) -> String {
    let stdBase = base.standardizedFileURL.path
    if path.hasPrefix(stdBase + "/") { return stdBase }
    let realBase = base.resolvingSymlinksInPath().path
    if path.hasPrefix(realBase + "/") { return realBase }
    let strippedBase = stripPrivateSystemPrefix(stdBase)
    if path.hasPrefix(strippedBase + "/") { return strippedBase }
    return stdBase
  }

  private func hasNoNestedSymlink(under realRoot: URL, suffix: String) -> Bool {
    var cursor = realRoot
    for part in suffix.split(separator: "/") {
      cursor.appendPathComponent(String(part))
      var info = stat()
      if Darwin.lstat(cursor.path, &info) == 0 {
        if (info.st_mode & mode_t(S_IFMT)) == mode_t(S_IFLNK) { return false }
      } else if errno != ENOENT {
        return false
      }
    }
    return true
  }

  private func matchingRememberedRoot(for raw: String) -> String? {
    let resolvedRaw = URL(fileURLWithPath: raw).standardizedFileURL.resolvingSymlinksInPath().path
    let normRaw = stripPrivateSystemPrefix(resolvedRaw).precomposedStringWithCanonicalMapping.lowercased()
    let candidates = records.compactMap { $0["path"] as? String }.sorted(by: { $0.count > $1.count })
    for root in candidates {
      let resolvedRoot = URL(fileURLWithPath: root).standardizedFileURL.resolvingSymlinksInPath().path
      let normRoot = stripPrivateSystemPrefix(resolvedRoot).precomposedStringWithCanonicalMapping.lowercased()
      if raw.hasPrefix(root + "/") ||
          resolvedRaw.hasPrefix(resolvedRoot + "/") ||
          normRaw.hasPrefix(normRoot + "/") {
        return root
      }
    }
    return nil
  }

  private func canonicalURL(_ raw: String, under spellings: [URL], realRoot: URL) -> URL? {
    guard isWellFormedAbsolutePath(raw) else { return nil }
    let url = URL(fileURLWithPath: raw).standardizedFileURL
    let normTarget = stripPrivateSystemPrefix(url.path).precomposedStringWithCanonicalMapping
    let normTargetLower = normTarget.lowercased()
    for spelling in spellings {
      let stdSpelling = spelling.standardizedFileURL
      let normBase = stripPrivateSystemPrefix(stdSpelling.path).precomposedStringWithCanonicalMapping
      let normBaseLower = normBase.lowercased()
      let exact = normTarget == normBase || normTargetLower == normBaseLower
      let inside = normTarget.hasPrefix(normBase + "/") || normTargetLower.hasPrefix(normBaseLower + "/")
      guard exact || inside else { continue }
      let suffix = exact ? "" : String(normTarget.dropFirst(normBase.count))
      let expected = URL(fileURLWithPath: realRoot.path + suffix).standardizedFileURL
      let resolved = url.resolvingSymlinksInPath()
      if (pathsEqualOnAPFS(resolved.path, realRoot.path) || beneath(resolved, realRoot)) &&
          pathsEqualOnAPFS(resolved.path, expected.path) &&
          hasNoNestedSymlink(under: realRoot, suffix: suffix) {
        return url
      }
    }
    return nil
  }

  private func canonicalAppURL(_ raw: String) -> URL? {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).standardizedFileURL
    let realHome = home.resolvingSymlinksInPath()
    // /var -> /private/var is a system alias ABOVE the container. A symlink
    // within the app tree, even one that points back inside, is not authorized.
    // On iOS APFS (case-insensitive, case-preserving, NFC/NFD), realpath returns
    // the on-disk casing (e.g. Images/Favorites vs images/favorites), so compare
    // canonically while still rejecting any nested symlink via lstat.
    return canonicalURL(raw, under: [home, realHome], realRoot: realHome)
  }

  // App-owned read-only authorization: allows the app sandbox home as well as
  // NSTemporaryDirectory(), FileManager.default.temporaryDirectory, and app
  // Caches (which in container hosts such as LiveContainer can resolve to the
  // host container's tmp/ or caches for image_picker, file_picker and pasted
  // inputs) while still rejecting any nested symlinks beneath the resolved root.
  private func appReadAuthorization(for raw: String) -> (url: URL, base: URL)? {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).standardizedFileURL
    let realHome = home.resolvingSymlinksInPath()
    if let url = canonicalURL(raw, under: [home, realHome], realRoot: realHome) {
      return (url, home)
    }
    var auxRoots: [URL] = [
      URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true).standardizedFileURL,
      FileManager.default.temporaryDirectory.standardizedFileURL,
    ]
    if let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?.standardizedFileURL {
      auxRoots.append(caches)
    }
    let homeTmp = home.appendingPathComponent("tmp", isDirectory: true)
    let realHomeTmp = realHome.appendingPathComponent("tmp", isDirectory: true)
    let resolvedHomeTmp = homeTmp.resolvingSymlinksInPath().path
    for root in auxRoots {
      let realRoot = root.resolvingSymlinksInPath()
      var spellings: [URL] = [root, realRoot]
      if pathsEqualOnAPFS(resolvedHomeTmp, realRoot.path) {
        spellings.append(homeTmp)
        spellings.append(realHomeTmp)
      }
      if let url = canonicalURL(raw, under: spellings, realRoot: realRoot) {
        return (url, realRoot)
      }
    }
    return nil
  }

  private func authorizedRoot(_ root: String) -> URL? {
    // App-owned Documents/Library/tmp are actual sandbox resources, not an
    // external grant. Check them before external grants so expired parent
    // bookmarks (e.g. in container hosts) can never override app-owned paths.
    if let app = canonicalAppURL(root) { return app }
    if let granted = grants[root] { return granted }
    if let matchedKey = grants.keys.first(where: { pathsEqualOnAPFS($0, root) }) {
      return grants[matchedKey]
    }
    return nil
  }

  private func write(_ arguments: Any?, _ result: @escaping FlutterResult) {
    guard let args = arguments as? [String: Any], let root = args["root"] as? String,
          let url = authorizedRoot(root) else {
      result(FlutterError(code: "output_folder_permission", message: "Output root is neither an active folder grant nor an app-owned directory", details: nil)); return
    }
    guard let folders = args["folders"] as? [String], folders.count <= 2, folders.allSatisfy(component),
          let stem = args["stem"] as? String, component(stem) else {
      result(FlutterError(code: "output_folder_invalid", message: "Invalid output subfolder or image name", details: nil)); return
    }
    // Older callers omit the extension: PNG only, as before. WebP must carry a
    // real RIFF/WEBP header; the name always follows the verified container.
    let fileExtension = (args["extension"] as? String) ?? "png"
    let head = Array((args["bytes"] as? FlutterStandardTypedData)?.data.prefix(12) ?? Data())
    guard let typed = args["bytes"] as? FlutterStandardTypedData,
          head.count == 12, typed.data.count <= 64 * 1024 * 1024,
          (fileExtension == "png" && Array(head[0..<8]) == [137, 80, 78, 71, 13, 10, 26, 10]) ||
          (fileExtension == "webp" && Array(head[0..<4]) == [82, 73, 70, 70] && Array(head[8..<12]) == [87, 69, 66, 80]) else {
      result(FlutterError(code: "output_folder_invalid", message: "Output requires a bounded PNG or WebP", details: nil)); return
    }
    let bytes = typed.data
    worker.async {
      do {
        var coordinationError: NSError?, savedName: String?, writeError: Error?
        NSFileCoordinator().coordinate(writingItemAt: url, options: .forMerging, error: &coordinationError) { coordinated in
          do {
            var directory = coordinated
            for folder in folders {
              directory.appendPathComponent(folder, isDirectory: true)
              guard self.beneath(directory, coordinated) else { throw self.problem("Output left selected folder") }
              if (try? directory.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == true { throw self.problem("Output subfolder is a symlink") }
              try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: nil)
            }
            for index in 0..<10000 {
              let name = stem + (index == 0 ? "" : "-\(index)") + "." + fileExtension
              let file = directory.appendingPathComponent(name)
              guard self.beneath(file, coordinated) else { throw self.problem("Output left selected folder") }
              do { try bytes.write(to: file, options: .withoutOverwriting); savedName = name; break }
              catch let error as NSError where error.domain == NSCocoaErrorDomain && error.code == NSFileWriteFileExistsError { continue }
            }
            guard savedName != nil else { throw self.problem("Unique image name limit reached") }
          } catch { writeError = error }
        }
        if let error = coordinationError { throw error }
        if let error = writeError { throw error }
        guard let name = savedName else { throw self.problem("No output file was written") }
        let logicalPath = ([root] + folders + [name]).joined(separator: "/")
        DispatchQueue.main.async { result(["path": logicalPath, "root": root, "coordinated": true]) }
      } catch {
        DispatchQueue.main.async { result(FlutterError(code: "output_folder_write", message: "Selected output folder is unavailable; previous images were not replaced", details: nil)) }
      }
    }
  }

  // Resolve authorization on the main thread before queueing IO. A remembered
  // but inactive grant is NOT a missing file, and never falls back to a sandbox
  // copy. App-container URLs are legitimate image-picker/import/session files.
  private func read(_ arguments: Any?, _ result: @escaping FlutterResult, probeOnly: Bool = false) {
    guard let args = arguments as? [String: Any], let raw = args["path"] as? String,
          raw.hasPrefix("/"), !raw.contains("\\"),
          raw.rangeOfCharacter(from: .controlCharacters) == nil,
          !raw.dropFirst().split(separator: "/", omittingEmptySubsequences: false).contains(where: { $0.isEmpty || $0 == "." || $0 == ".." }) else {
      result(FlutterError(code: "output_folder_invalid", message: "Invalid image path", details: nil)); return
    }
    let limit = args["maxBytes"] as? Int ?? 64 * 1024 * 1024
    guard limit > 0, limit <= 64 * 1024 * 1024 else {
      result(FlutterError(code: "output_folder_invalid", message: "Invalid image size limit", details: nil)); return
    }
    let file = URL(fileURLWithPath: raw).standardizedFileURL
    let base: URL
    let external: Bool
    if let appRead = appReadAuthorization(for: raw) {
      base = appRead.base; external = false
    } else if let root = matchingRememberedRoot(for: raw) {
      guard let granted = grants[root] else {
        result(FlutterError(code: "output_folder_permission", message: "Output folder access expired; reselect the folder. History was retained", details: nil)); return
      }
      base = granted; external = true
    } else {
      result(FlutterError(code: "output_folder_permission", message: "Image has no active saved folder grant", details: nil)); return
    }
    guard sameLogicalSpelling(file.path, raw), beneath(file.resolvingSymlinksInPath(), base.resolvingSymlinksInPath()) else {
      result(FlutterError(code: "output_folder_invalid", message: "Image path left its authorized folder", details: nil)); return
    }
    worker.async {
      var error: NSError?, bytes: Data?, readError: Error?, probed = false
      NSFileCoordinator().coordinate(readingItemAt: file, options: [], error: &error) { coordinated in
        do {
          guard self.beneath(coordinated.resolvingSymlinksInPath(), base.resolvingSymlinksInPath()) else { throw self.problem("Coordinated image left authorized folder") }
          let values = try coordinated.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
          guard values.isRegularFile == true, values.isSymbolicLink != true, let count = values.fileSize,
                count > 0, count <= limit else { throw self.problem("Invalid or oversized image") }
          if probeOnly { probed = true; return }
          // POSIX read reports errno on iOS 12 instead of raising an ObjC
          // FileHandle exception. All IO stays inside this coordinated grant.
          let descriptor = Darwin.open(coordinated.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
          guard descriptor >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno), userInfo: nil) }
          defer { _ = Darwin.close(descriptor) }
          var descriptorValues = stat()
          if Darwin.fstat(descriptor, &descriptorValues) != 0 {
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno), userInfo: nil)
          }
          guard (descriptorValues.st_mode & mode_t(S_IFMT)) == mode_t(S_IFREG),
                descriptorValues.st_size > 0, descriptorValues.st_size <= off_t(limit) else { throw self.problem("Invalid or oversized image descriptor") }
          var data = Data()
          var buffer = [UInt8](repeating: 0, count: 64 * 1024)
          while data.count <= limit {
            let requested = min(buffer.count, limit + 1 - data.count)
            let count = buffer.withUnsafeMutableBytes { Darwin.read(descriptor, $0.baseAddress!, requested) }
            if count < 0 {
              let code = errno
              if code == EINTR { continue }
              throw NSError(domain: NSPOSIXErrorDomain, code: Int(code), userInfo: nil)
            }
            if count == 0 { break }
            data.append(contentsOf: buffer.prefix(count))
          }
          guard !data.isEmpty, data.count <= limit else { throw self.problem("Image changed size during read") }
          bytes = data
        } catch { readError = error }
      }
      DispatchQueue.main.async {
        if let failure = error ?? (readError as NSError?) {
          // Provider offline/permission/materialization failures can resemble a
          // missing file. Only a local app-container no-such-file is deletable.
          let missing = !external && ((failure.domain == NSCocoaErrorDomain &&
            [NSFileNoSuchFileError, NSFileReadNoSuchFileError].contains(failure.code)) ||
            (failure.domain == NSPOSIXErrorDomain && failure.code == Int(ENOENT)))
          result(FlutterError(code: missing ? "output_image_missing" : "output_folder_read",
            message: "Image unavailable; reconnect or reselect its folder. Original history was retained", details: nil))
        } else if probeOnly && probed { result(["available": true, "coordinated": true]) }
        else if let data = bytes { result(FlutterStandardTypedData(bytes: data)) }
        else { result(FlutterError(code: "output_folder_read", message: "Image unavailable; original history was retained", details: nil)) }
      }
    }
  }
  // Read-only counterpart recovery. A parent-directory coordinator proves the
  // bounded candidate list; a separate exact-item coordinator pins its bytes.
  // No path argument creates a new grant and no uncoordinated fallback is used.
  private func findConvertedWebp(_ arguments: Any?, _ result: @escaping FlutterResult) {
    guard let args = arguments as? [String: Any], let raw = args["path"] as? String else {
      result(FlutterError(code:"output_folder_invalid", message:"Invalid source image path", details:nil)); return
    }
    let maxBytes = args["maxBytes"] as? Int ?? 64 * 1024 * 1024
    guard maxBytes > 0, maxBytes <= 64 * 1024 * 1024 else {
      result(FlutterError(code:"output_folder_invalid", message:"Invalid converted image limit", details:nil)); return
    }
    let context: MutationContext
    do { context = try mutationContext(raw, []) }
    catch { result(FlutterError(code:"output_folder_permission", message:"Image provider unavailable; history retained", details:nil)); return }
    let source = URL(fileURLWithPath:raw).standardizedFileURL
    let parent = source.deletingLastPathComponent(), stem = source.deletingPathExtension().lastPathComponent
    let logicalParent = (raw as NSString).deletingLastPathComponent
    guard !stem.isEmpty, component(source.lastPathComponent),
          ["png", "jpg", "jpeg"].contains(source.pathExtension.lowercased()) else {
      result(FlutterError(code:"output_folder_invalid", message:"Invalid source image name", details:nil)); return
    }
    worker.async {
      do {
        func entries(_ directory: URL) throws -> [URL] {
          let values = try directory.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
          guard values.isDirectory == true, values.isSymbolicLink != true else { throw self.problem("Parent is not a regular authorized directory") }
          var failed = false
          guard let listing = FileManager.default.enumerator(at:directory,
              includingPropertiesForKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey],
              options:[.skipsSubdirectoryDescendants,.skipsPackageDescendants],
              errorHandler:{ _,_ in failed = true; return false }) else { throw self.problem("Parent cannot be enumerated") }
          var rows: [URL] = []
          for case let item as URL in listing {
            guard rows.count < 10000 else { throw self.problem("Directory exceeds recovery bound") }
            rows.append(item)
          }
          if failed { throw self.problem("Parent enumeration was inconclusive") }
          return rows
        }
        func originalExists(_ physicalParent: URL, _ listing: [URL]) throws -> Bool {
          if listing.contains(where:{ $0.lastPathComponent == source.lastPathComponent }) { return true }
          var info = stat()
          if Darwin.lstat(physicalParent.appendingPathComponent(source.lastPathComponent).path, &info) == 0 { return true }
          guard errno == ENOENT else { throw NSError(domain:NSPOSIXErrorDomain,code:Int(errno),userInfo:nil) }
          return false
        }
        func candidates(_ listing: [URL]) -> [URL] {
          listing.filter { $0.pathExtension.lowercased() == "webp" && $0.deletingPathExtension().lastPathComponent == stem }
        }
        var coordinationError: NSError?, operationError: Error?, output: [String: Any]?, candidate: URL?
        NSFileCoordinator().coordinate(readingItemAt:parent, options:[], error:&coordinationError) { actualParent in
          do {
            if self.pathsEqualOnAPFS(parent.resolvingSymlinksInPath().path, context.base.resolvingSymlinksInPath().path) {
              guard self.pathsEqualOnAPFS(actualParent.resolvingSymlinksInPath().path, context.base.resolvingSymlinksInPath().path) else { throw self.problem("Parent left authorized root") }
            } else { try self.checkedMutationURL(parent, actualParent, context) }
            let rows = try entries(actualParent)
            if try originalExists(actualParent, rows) {
              output = ["sourcePath":raw,"state":"original","available":true,"coordinated":true]; return
            }
            let matches = candidates(rows)
            if matches.isEmpty {
              output = ["sourcePath":raw,"state":context.external ? "blocked" : "missing",
                        "sourceMissing":true,"available":true,"coordinated":true]; return
            }
            guard matches.count == 1 else {
              output = ["sourcePath":raw,"state":"blocked","available":true,"coordinated":true]; return
            }
            let logical = parent.appendingPathComponent(matches[0].lastPathComponent)
            try self.checkedMutationURL(logical, matches[0], context)
            let (_, info) = try self.mutationIdentity(matches[0])
            guard self.regularMutationFile(info), info.st_size <= Int64(maxBytes) else { throw self.problem("Counterpart is not a regular bounded image") }
            candidate = logical
          } catch { operationError = error }
        }
        if let error = coordinationError { throw error }
        if let error = operationError { throw error }
        if let logical = candidate {
          NSFileCoordinator().coordinate(readingItemAt:logical, options:[], error:&coordinationError) { actual in
            do {
              try self.checkedMutationURL(logical, actual, context)
              let rows = try entries(actual.deletingLastPathComponent())
              guard try !originalExists(actual.deletingLastPathComponent(), rows),
                    candidates(rows).count == 1,
                    candidates(rows)[0].lastPathComponent == logical.lastPathComponent else {
                throw self.problem("Counterpart changed during recovery")
              }
              let (identity, info) = try self.mutationIdentity(actual)
              guard self.regularMutationFile(info), info.st_size <= Int64(maxBytes) else { throw self.problem("Counterpart is not a regular bounded image") }
              let bytes = try self.readMutationBytes(actual, identity, maxBytes:maxBytes)
              // Dart verifies RIFF structure, complete WebP decoding and exact
              // history dimensions before changing only the stored filePath.
              let reportedPath = logicalParent == "/" ? "/" + logical.lastPathComponent : logicalParent + "/" + logical.lastPathComponent
              output = ["sourcePath":raw,"path":reportedPath,"state":"candidate",
                        "sourceMissing":true,"available":true,"coordinated":true,
                        "bytes":FlutterStandardTypedData(bytes:bytes)]
            } catch { operationError = error }
          }
          if let error = coordinationError { throw error }
          if let error = operationError { throw error }
        }
        guard let value = output else { throw self.problem("No coordinated recovery result") }
        DispatchQueue.main.async { result(value) }
      } catch {
        DispatchQueue.main.async { result(FlutterError(code:"output_folder_read", message:"Converted image lookup was inconclusive; original history retained", details:nil)) }
      }
    }
  }

  // Receipts are bounded, process-local identities, not persisted permissions or
  // proof that every remembered grant is a current managed output directory.
  private struct MutationContext {
    let base: URL
    let external: Bool
    let managedRoot: String?
  }
  private struct MutationRecord {
    let file: URL
    let context: MutationContext
    let identity: String
    let created: Bool
  }
  private var mutationReceipts: [String: MutationRecord] = [:]
  private var mutationOrder: [String] = []

  private func mutationContext(_ raw: String, _ roots: [String]) throws -> MutationContext {
    guard raw.hasPrefix("/"), !raw.contains("\\"),
          raw.rangeOfCharacter(from: .controlCharacters) == nil,
          !raw.dropFirst().split(separator: "/", omittingEmptySubsequences: false).contains(where: { $0.isEmpty || $0 == "." || $0 == ".." }),
          roots.count <= 2 else { throw problem("Invalid mutation path") }
    let file = URL(fileURLWithPath: raw).standardizedFileURL
    let base: URL
    let external: Bool
    if canonicalAppURL(raw) != nil {
      base = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).standardizedFileURL; external = false
    } else if let root = matchingRememberedRoot(for: raw) {
      guard let grant = grants[root] else { throw problem("Directory permission unavailable; history retained") }
      base = grant; external = true
    } else {
      throw problem("No current native access to image")
    }
    // Ownership is the caller's CURRENT managed-root policy, not grants.keys.
    let owned = roots.first(where: { root in
      guard let authorized = authorizedRoot(root), beneath(file, authorized) else { return false }
      return sameLogicalSpelling(authorized.standardizedFileURL.path, root)
    })
    return MutationContext(base: base, external: external, managedRoot: owned)
  }
  private func checkedMutationURL(_ original: URL, _ coordinated: URL, _ context: MutationContext) throws {
    let base = context.base.standardizedFileURL
    guard beneath(original, base) else { throw problem("Mutation left its authorized root") }
    let realBase = base.resolvingSymlinksInPath()
    let normBase = stripPrivateSystemPrefix(base.path).precomposedStringWithCanonicalMapping
    let normOriginal = stripPrivateSystemPrefix(original.standardizedFileURL.path).precomposedStringWithCanonicalMapping
    let suffix = String(normOriginal.dropFirst(normBase.count))
    let expected = URL(fileURLWithPath: realBase.path + suffix).standardizedFileURL
    guard pathsEqualOnAPFS(coordinated.resolvingSymlinksInPath().path, expected.path),
          beneath(expected, realBase) else { throw problem("Coordinator changed file identity or root") }
    // Permit only system aliases above root, never links within its subtree.
    var cursor = realBase
    for part in suffix.split(separator: "/") {
      cursor.appendPathComponent(String(part))
      var info = stat()
      if Darwin.lstat(cursor.path, &info) == 0 {
        guard (info.st_mode & mode_t(S_IFMT)) != mode_t(S_IFLNK) else { throw problem("Nested links cannot authorize mutation") }
      } else if errno != ENOENT { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno), userInfo: nil) }
    }
  }
  private func mutationIdentity(_ file: URL) throws -> (String, stat) {
    var info = stat()
    guard Darwin.lstat(file.path, &info) == 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno), userInfo: nil) }
    return (mutationIdentityValue(info), info)
  }
  private func mutationIdentityValue(_ info: stat) -> String {
    "\(info.st_dev):\(info.st_ino):\(info.st_size):\(info.st_mtimespec.tv_sec):\(info.st_mtimespec.tv_nsec):\(info.st_ctimespec.tv_sec):\(info.st_ctimespec.tv_nsec)"
  }
  private func regularMutationFile(_ info: stat) -> Bool {
    (info.st_mode & mode_t(S_IFMT)) == mode_t(S_IFREG) && info.st_size > 0 && info.st_size <= 64 * 1024 * 1024
  }
  private func mutationDescription(_ file: URL, _ context: MutationContext, _ state: String,
                                   logicalPath: String? = nil,
                                   identity: String? = nil, created: Bool = false) -> [String: Any] {
    let reportedPath = logicalPath ?? file.path
    let reportedRoot = matchingRootSpelling(for: reportedPath, base: context.base)
    var value: [String: Any] = ["path":reportedPath, "root":reportedRoot, "state":state,
      "coordinated":true, "available":true, "created":created]
    if let managed = context.managedRoot { value["managedRoot"] = managed }
    if let identity = identity {
      let token = UUID().uuidString.lowercased()
      mutationReceipts[token] = MutationRecord(file:file, context:context, identity:identity, created:created)
      mutationOrder.append(token)
      if mutationOrder.count > 512 { mutationReceipts.removeValue(forKey: mutationOrder.removeFirst()) }
      value["receipt"] = token
    }
    return value
  }
  private func readMutationBytes(_ file: URL, _ expected: String, maxBytes: Int = 64 * 1024 * 1024) throws -> Data {
    let fd = Darwin.open(file.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
    guard fd >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code:Int(errno), userInfo:nil) }
    defer { _ = Darwin.close(fd) }
    var before = stat()
    guard maxBytes > 0, maxBytes <= 64 * 1024 * 1024, Darwin.fstat(fd, &before) == 0, regularMutationFile(before), before.st_size <= Int64(maxBytes), mutationIdentityValue(before) == expected, try mutationIdentity(file).0 == expected else { throw problem("Image identity changed before copy") }
    var data = Data(), buffer = [UInt8](repeating:0, count:64 * 1024)
    while data.count <= maxBytes {
      let requested = min(buffer.count, maxBytes + 1 - data.count)
      let count = buffer.withUnsafeMutableBytes { Darwin.read(fd, $0.baseAddress!, requested) }
      if count < 0 { if errno == EINTR { continue }; throw NSError(domain:NSPOSIXErrorDomain, code:Int(errno), userInfo:nil) }
      if count == 0 { break }
      data.append(contentsOf:buffer.prefix(count))
    }
    guard data.count <= maxBytes, data.count == Int(before.st_size), try mutationIdentity(file).0 == expected else { throw problem("Image identity changed during copy") }
    return data
  }
  private func mutate(_ method: String, _ arguments: Any?, _ result: @escaping FlutterResult) {
    guard let args = arguments as? [String: Any], let path = args["path"] as? String else {
      result(FlutterError(code:"output_folder_invalid", message:"Invalid mutation request", details:nil)); return
    }
    let context: MutationContext
    do {
      let roots: [String]
      if method == "describe" { guard let selected = args["managedRoots"] as? [String] else { throw problem("Managed roots required") }; roots = selected }
      else { roots = [] }
      context = try mutationContext(path, roots)
    } catch { result(FlutterError(code:"output_folder_permission", message:"Image provider unavailable; history retained", details:nil)); return }
    let file = URL(fileURLWithPath:path).standardizedFileURL
    worker.async {
      do {
        var coordinationError: NSError?, operationError: Error?, output: [String: Any]?
        if method == "describe" {
          NSFileCoordinator().coordinate(readingItemAt:file, options:[], error:&coordinationError) { actual in
            do {
              try self.checkedMutationURL(file, actual, context)
              do {
                let (identity, info) = try self.mutationIdentity(actual)
                output = self.mutationDescription(file, context, self.regularMutationFile(info) ? "file" : "other", logicalPath:path, identity:self.regularMutationFile(info) ? identity : nil)
              } catch let error as NSError where !context.external && error.domain == NSPOSIXErrorDomain && error.code == Int(ENOENT) {
                // Only an accessible app-container parent may establish missing.
                _ = try FileManager.default.contentsOfDirectory(atPath:actual.deletingLastPathComponent().path)
                output = self.mutationDescription(file, context, "missing", logicalPath:path)
              }
            } catch { operationError = error }
          }
        } else {
          guard let token = args["receipt"] as? String, let record = self.mutationReceipts[token],
                self.sameLogicalSpelling(record.file.path, path),
                self.pathsEqualOnAPFS(record.context.base.resolvingSymlinksInPath().path, context.base.resolvingSymlinksInPath().path) else { throw self.problem("Mutation identity receipt expired") }
          if method == "copyForRename" {
            guard let stem = args["stem"] as? String, self.component(stem) else { throw self.problem("Invalid image name") }
            let parent = file.deletingLastPathComponent()
            let logicalParent = (path as NSString).deletingLastPathComponent
            let ext = file.pathExtension.isEmpty ? "png" : file.pathExtension
            var copied = false
            var cachedBytes: Data?
            // Coordinate each exact candidate item, not just its parent (a
            // parent-directory writer does not wait for every child reader).
            for index in 1...10000 {
              let name = stem + (index == 1 ? "" : "-\(index)") + "." + ext
              let logical = parent.appendingPathComponent(name)
              let logicalDestPath = logicalParent == "/" ? "/" + name : logicalParent + "/" + name
              var collision = false
              NSFileCoordinator().coordinate(readingItemAt:file, options:[], writingItemAt:logical, options:[], error:&coordinationError) { actual, destination in
                do {
                  try self.checkedMutationURL(file, actual, record.context)
                  try self.checkedMutationURL(logical, destination, record.context)
                  guard try self.mutationIdentity(actual).0 == record.identity else { throw self.problem("Source identity changed during rename") }
                  let bytes: Data
                  if let cached = cachedBytes { bytes = cached }
                  else { bytes = try self.readMutationBytes(actual, record.identity); cachedBytes = bytes }
                  do { try bytes.write(to:destination, options:.withoutOverwriting) }
                  catch let error as NSError where error.domain == NSCocoaErrorDomain && error.code == NSFileWriteFileExistsError { collision = true; return }
                  let (identity, info) = try self.mutationIdentity(destination)
                  guard self.regularMutationFile(info) else { throw self.problem("Created file identity unavailable") }
                  output = ["sourcePath":path,"sourceReceipt":token,"coordinated":true,"createdExclusive":true,
                    "destination":self.mutationDescription(logical,record.context,"file",logicalPath:logicalDestPath,identity:identity,created:true)]
                  copied = true
                } catch { operationError = error }
              }
              if coordinationError != nil || operationError != nil || copied { break }
              guard collision else { throw self.problem("No exclusive destination was created") }
            }
            if coordinationError == nil && operationError == nil && !copied { throw self.problem("Unique rename limit reached") }
          } else {
            guard method == "deleteFile", record.created || record.context.managedRoot != nil else { throw self.problem("Access permission is not ownership") }
            NSFileCoordinator().coordinate(writingItemAt:file, options:.forDeleting, error:&coordinationError) { actual in
              do {
                try self.checkedMutationURL(file, actual, record.context)
                let (identity, info) = try self.mutationIdentity(actual)
                guard identity == record.identity, self.regularMutationFile(info) else { throw self.problem("File was concurrently replaced; retained") }
                try FileManager.default.removeItem(at:actual)
                self.mutationReceipts.removeValue(forKey:token)
                output = ["path":path,"receipt":token,"coordinated":true,"identityVerified":true,"deleted":true]
              } catch { operationError = error }
            }
          }
        }
        if let error = coordinationError { throw error }
        if let error = operationError { throw error }
        guard let output = output else { throw self.problem("No coordinated mutation result") }
        DispatchQueue.main.async { result(output) }
      } catch {
        DispatchQueue.main.async { result(FlutterError(code:"output_folder_mutation", message:"Coordinated image mutation failed; no fallback was used. Reconnect or reselect its folder", details:nil)) }
      }
    }
  }

}
