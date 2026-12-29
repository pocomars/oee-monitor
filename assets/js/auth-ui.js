(function () {
  "use strict";

  var nav = document.querySelector(".primary-nav");
  if (!nav) return;

  function setAuthError(message) {
    var label = document.getElementById("connection-label");
    var dot = document.querySelector("#connection-status .status-dot");
    if (label) label.textContent = message;
    if (dot) {
      dot.classList.remove("is-checking");
      dot.classList.add("is-offline");
    }
  }

  function hasActiveOperatorSession(username) {
    try {
      var saved = sessionStorage.getItem("oee-operator-active-session");
      if (!saved) return false;
      var session = JSON.parse(saved);
      var today = new Date();
      var localDate = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") +
        "-" + String(today.getDate()).padStart(2, "0");
      return session.date === localDate && session.operator === username;
    } catch (error) {
      return false;
    }
  }

  fetch("/api/auth/me")
    .then(function (response) {
      if (response.status === 401) {
        window.location.assign("/login.html");
        return null;
      }
      if (!response.ok) throw new Error("Sesi login tidak dapat diverifikasi.");
      return response.json();
    })
    .then(function (result) {
      if (!result) return;
      var user = document.createElement("span");
      user.className = "auth-nav-user";
      user.textContent = result.user.username;
      nav.appendChild(user);

      if (result.user.role === "operator" && hasActiveOperatorSession(result.user.username)) {
        var sessionLink = document.createElement("a");
        sessionLink.className = "nav-link nav-link-operator";
        sessionLink.href = "/pages/operator-session.html";
        sessionLink.textContent = "Kembali ke Hitung OK/NG";
        if (window.location.pathname.endsWith("/operator-session.html")) {
          sessionLink.classList.add("is-active");
          sessionLink.setAttribute("aria-current", "page");
        }
        nav.appendChild(sessionLink);
      }

      if (result.user.role === "admin") {
        if (!nav.querySelector('a[href$="master-data.html"]')) {
          var masterDataLink = document.createElement("a");
          masterDataLink.className = "nav-link";
          masterDataLink.href = "/pages/master-data.html";
          masterDataLink.textContent = "Master produksi";
          nav.appendChild(masterDataLink);
        }

        var adminLink = document.createElement("a");
        adminLink.className = "nav-link";
        adminLink.href = "/pages/admin.html";
        adminLink.textContent = "Kelola operator";
        nav.appendChild(adminLink);
      }

      var logoutButton = document.createElement("button");
      logoutButton.className = "nav-link auth-logout";
      logoutButton.type = "button";
      logoutButton.textContent = "Keluar";
      logoutButton.addEventListener("click", function () {
        logoutButton.disabled = true;
        fetch("/api/auth/logout", { method: "POST" })
          .then(function (response) {
            if (!response.ok) throw new Error("Logout gagal.");
            window.location.assign("/login.html");
          })
          .catch(function (error) {
            setAuthError(error.message);
            logoutButton.disabled = false;
          });
      });
      nav.appendChild(logoutButton);
    })
    .catch(function (error) {
      setAuthError(error.message);
    });
}());
