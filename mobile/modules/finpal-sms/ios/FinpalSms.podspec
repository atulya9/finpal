Pod::Spec.new do |s|
  s.name           = 'FinpalSms'
  s.version        = '1.0.0'
  s.summary        = 'On-device bank text capture'
  s.description    = 'Queues bank texts from Android SMS and iOS Shortcuts'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Finpal'
  s.homepage       = 'https://finpal.site'
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => 'https://github.com/atulya9/finpal.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
  s.swift_version = '5.9'
end
