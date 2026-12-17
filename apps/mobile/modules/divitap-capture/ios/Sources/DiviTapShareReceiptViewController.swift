import Foundation
import UIKit
import UniformTypeIdentifiers

/// Share Extension view controller for importing total-only receipt text or images into DiviTap's Pending Inbox.
public final class DiviTapShareReceiptViewController: UIViewController {
  private let store = DiviTapCaptureStore()

  public override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    handleSharedItems()
  }

  private func handleSharedItems() {
    guard let items = extensionContext?.inputItems as? [NSExtensionItem] else {
      finishExtension()
      return
    }

    for item in items {
      for provider in item.attachments ?? [] {
        if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
          provider.loadItem(forTypeIdentifier: UTType.image.identifier, options: nil) { data, _ in
            if let url = data as? URL, let img = UIImage(contentsOfFile: url.path) {
              DiviTapReceiptParser.recognizeTotalOnly(image: img, sourcePackage: "ios_share_sheet") { parsed in
                if let parsed { _ = self.store.upsert(parsed) }
                self.finishExtension()
              }
              return
            }
            if let img = data as? UIImage {
              DiviTapReceiptParser.recognizeTotalOnly(image: img, sourcePackage: "ios_share_sheet") { parsed in
                if let parsed { _ = self.store.upsert(parsed) }
                self.finishExtension()
              }
              return
            }
            self.finishExtension()
          }
          return
        }

        if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
          provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { data, _ in
            if let text = data as? String,
               let parsed = DiviTapReceiptParser.parseTotalOnly(rawText: text, sourcePackage: "ios_share_sheet") {
              _ = self.store.upsert(parsed)
            }
            self.finishExtension()
          }
          return
        }
      }
    }

    finishExtension()
  }

  private func finishExtension() {
    DispatchQueue.main.async {
      self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
  }
}
