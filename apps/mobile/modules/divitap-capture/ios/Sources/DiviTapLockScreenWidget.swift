import SwiftUI
import WidgetKit

@available(iOS 17.0, *)
public struct DiviTapQuickCaptureEntry: TimelineEntry {
  public let date: Date
  public let unreviewedCount: Int
}

@available(iOS 17.0, *)
public struct DiviTapQuickCaptureProvider: TimelineProvider {
  public func placeholder(in context: Context) -> DiviTapQuickCaptureEntry {
    DiviTapQuickCaptureEntry(date: Date(), unreviewedCount: 0)
  }

  public func getSnapshot(in context: Context, completion: @escaping (DiviTapQuickCaptureEntry) -> Void) {
    let count = DiviTapCaptureStore().listAll().filter { $0.decision == .UNREVIEWED }.count
    completion(DiviTapQuickCaptureEntry(date: Date(), unreviewedCount: count))
  }

  public func getTimeline(in context: Context, completion: @escaping (Timeline<DiviTapQuickCaptureEntry>) -> Void) {
    let count = DiviTapCaptureStore().listAll().filter { $0.decision == .UNREVIEWED }.count
    let entry = DiviTapQuickCaptureEntry(date: Date(), unreviewedCount: count)
    completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(15 * 60))))
  }
}

@available(iOS 17.0, *)
public struct DiviTapLockScreenWidget: Widget {
  public let kind = "DiviTapLockScreenCaptureWidget"

  public init() {}

  public var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: DiviTapQuickCaptureProvider()) { entry in
      Link(destination: URL(string: "divitap://capture?source=lockscreen_widget")!) {
        VStack(alignment: .leading, spacing: 2) {
          Label("DiviTap", systemImage: "plus.circle.fill")
            .font(.caption.bold())
          Text(entry.unreviewedCount > 0 ? "\(entry.unreviewedCount) pending" : "Quick capture")
            .font(.caption2)
        }
      }
      .containerBackground(.fill.tertiary, for: .widget)
    }
    .configurationDisplayName("DiviTap Quick Capture")
    .description("Jump straight to payment capture or Pending Inbox from your Lock Screen.")
    .supportedFamilies([.accessoryCircular, .accessoryRectangular])
  }
}
