import Flutter
import GoogleSignIn
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    GIDSignIn.sharedInstance.handle(url) || super.application(application, open: url, options: options)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    FlutterMethodChannel(name: "app.dailio/google", binaryMessenger: engineBridge.applicationRegistrar.messenger())
      .setMethodCallHandler { call, result in
        if call.method == "clear" {
          GIDSignIn.sharedInstance.signOut()
          result(nil)
          return
        }
        guard call.method == "credential" else {
          result(FlutterMethodNotImplemented)
          return
        }
        guard let arguments = call.arguments as? [String: String],
              let serverId = arguments["clientId"], !serverId.isEmpty,
              let nonce = arguments["nonce"], !nonce.isEmpty,
              let clientId = Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String,
              !clientId.isEmpty, !clientId.hasPrefix("$("),
              let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              let root = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else {
          result(FlutterError(code: "google-unavailable", message: nil, details: nil))
          return
        }
        GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientId, serverClientID: serverId)
        GIDSignIn.sharedInstance.signIn(withPresenting: root, hint: nil, additionalScopes: nil, nonce: nonce) {
          signIn, error in
          if (error as NSError?)?.domain == kGIDSignInErrorDomain && (error as NSError?)?.code == -5 {
            result(nil)
          } else if let token = signIn?.user.idToken?.tokenString {
            result(token)
          } else {
            result(FlutterError(code: "google-unavailable", message: nil, details: nil))
          }
        }
      }
  }
}
