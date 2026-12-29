(function () {
  "use strict";

  var form = document.getElementById("login-form");
  var errorBox = document.getElementById("login-error");
  var submitButton = document.getElementById("login-submit");
  var passwordInput = document.getElementById("login-password");
  var passwordToggle = document.getElementById("toggle-password");

  passwordToggle.addEventListener("click", function () {
    var isVisible = passwordInput.type === "text";
    passwordInput.type = isVisible ? "password" : "text";
    passwordToggle.textContent = isVisible ? "Lihat" : "Sembunyi";
    passwordToggle.setAttribute("aria-label", isVisible ? "Tampilkan password" : "Sembunyikan password");
    passwordToggle.setAttribute("aria-pressed", String(!isVisible));
  });

  function readResponse(response) {
    return response.text().then(function (text) {
      var body;
      try {
        body = JSON.parse(text);
      } catch (error) {
        throw new Error("Respons server tidak valid.");
      }
      if (!response.ok) throw new Error(body.error || "Login gagal.");
      return body;
    });
  }

  function destinationAfterLogin(role) {
    var defaultPath = role === "admin" ? "/pages/admin.html" : "/pages/operator.html";
    if (role !== "operator") return defaultPath;

    var requestedPath = new URLSearchParams(window.location.search).get("next");
    if (!requestedPath || requestedPath.charAt(0) !== "/" || requestedPath.charAt(1) === "/") {
      return defaultPath;
    }

    try {
      var destination = new URL(requestedPath, window.location.origin);
      if (destination.origin === window.location.origin &&
          destination.pathname === "/pages/operator.html") {
        return destination.pathname + destination.search;
      }
    } catch (error) {
      return defaultPath;
    }
    return defaultPath;
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");
    submitButton.disabled = true;
    submitButton.textContent = "Memeriksa...";

    fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: form.elements.username.value,
        password: form.elements.password.value
      })
    })
      .then(readResponse)
      .then(function (result) {
      window.location.assign(destinationAfterLogin(result.user.role));
      })
      .catch(function (error) {
        errorBox.textContent = error instanceof TypeError
          ? "Tidak dapat menghubungi server. Pastikan ponsel terhubung ke Wi-Fi yang sama."
          : error.message;
        errorBox.classList.add("is-visible");
        submitButton.disabled = false;
        submitButton.textContent = "Masuk";
      });
  });
}());
