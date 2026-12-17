require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', '..', '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'DiviTapCapture'
  s.version        = package['version'] || '0.1.0'
  s.summary        = 'DiviTap iOS payment capture via App Intents, Shortcuts, WidgetKit, Share Sheet, and Apple Vision total-only receipt scan.'
  s.description    = 'Privacy-first local payment capture module for DiviTap.'
  s.license        = 'MIT'
  s.author         = 'DiviTap'
  s.homepage       = 'https://divitap.app'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision', 'CryptoKit', 'Security', 'AppIntents', 'WidgetKit'

  s.source_files = 'Sources/**/*.swift'
end
