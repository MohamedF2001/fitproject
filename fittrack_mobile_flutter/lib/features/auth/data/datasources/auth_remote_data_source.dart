import '../../../../core/models/models.dart';
import '../../../../core/network/api_services.dart';

class AuthRemoteDataSource {
  const AuthRemoteDataSource(this.api);
  final AuthApiService api;
  Future<AuthResponseModel> login(String email, String password) =>
      api.login(email, password);
  Future<AuthResponseModel> register({
    required String nom,
    required String telephone,
    required String email,
    required String password,
  }) => api.register(
    nom: nom,
    telephone: telephone,
    email: email,
    motDePasse: password,
  );
  Future<UserModel> profile() => api.profile();
  Future<AuthResponseModel> updateProfile(Map<String, dynamic> input) =>
      api.updateProfile(input);
}
