package app.dailio.dailio_operator

import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val manager = CredentialManager.create(this)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "app.dailio/google").setMethodCallHandler { call, result ->
            when (call.method) {
                "credential" -> {
                    val clientId = call.argument<String>("clientId")
                    val nonce = call.argument<String>("nonce")
                    if (clientId.isNullOrBlank() || nonce.isNullOrBlank()) {
                        result.error("google-unavailable", null, null)
                    } else {
                        signIn(manager, clientId, nonce, result)
                    }
                }
                "clear" -> manager.clearCredentialStateAsync(
                    ClearCredentialStateRequest(), null, mainExecutor,
                    object : CredentialManagerCallback<Void?, ClearCredentialException> {
                        override fun onResult(ignored: Void?) = result.success(null)
                        override fun onError(error: ClearCredentialException) = result.success(null)
                    },
                )
                else -> result.notImplemented()
            }
        }
    }

    private fun signIn(manager: CredentialManager, clientId: String, nonce: String, result: MethodChannel.Result) {
        val option = GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        manager.getCredentialAsync(this, request, null, mainExecutor,
            object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                override fun onResult(response: GetCredentialResponse) {
                    val credential = response.credential
                    if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                        result.error("google-unavailable", null, null)
                        return
                    }
                    try {
                        result.success(GoogleIdTokenCredential.createFrom(credential.data).idToken)
                    } catch (error: Exception) {
                        result.error("google-unavailable", null, null)
                    }
                }

                override fun onError(error: GetCredentialException) {
                    if (error is GetCredentialCancellationException) result.success(null)
                    else result.error("google-unavailable", null, null)
                }
            },
        )
    }
}
