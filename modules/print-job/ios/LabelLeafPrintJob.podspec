Pod::Spec.new do |s|
  s.name           = 'LabelLeafPrintJob'
  s.version        = '1.0.0'
  s.summary        = 'LabelLeaf print dialog, with the copies and page range controls the free count allows'
  s.description    = 'LabelLeaf local print module. On an iPhone it presents the system print dialog for a PDF the app built, hiding the copies and page range controls for a counted free print.'
  s.license        = { :type => 'MIT' }
  s.author         = 'Gathering Moss'
  s.homepage       = 'https://docs.expo.dev'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: 'https://github.com/HydraCoreSystems/labelleaf.git' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end
