// Populates the Linux download card from the latest stable GitHub release.
(() => {
  const card = document.querySelector("[data-releases]");
  if (!card) return;

  const repo = card.dataset.repo;
  const endpoint = `https://api.github.com/repos/${repo}/releases/latest`;

  // deb uses Debian arch names, everything else uses the uname ones.
  const ARCH_TOKENS = {
    x86_64: ["x86_64", "amd64"],
    aarch64: ["aarch64", "arm64"],
  };
  const EXTENSIONS = {
    flatpak: ".flatpak",
    appimage: ".appimage",
    deb: ".deb",
    rpm: ".rpm",
  };
  const ARCH_DESCRIPTIONS = {
    x86_64: "Most desktops and laptops.",
    aarch64: "Some laptops and mobile devices.",
  };

  const version = card.querySelector("[data-version]");
  const releaseDate = card.querySelector("[data-release-date]");
  const notice = card.querySelector("[data-notice]");
  const archDescription = document.querySelector("[data-arch-description]");
  const archNote = document.querySelector("[data-arch-note]");
  const caution = document.querySelector("#installation .caution");
  const archButtons = [...document.querySelectorAll("[data-arch]")];
  const formatButtons = [...card.querySelectorAll("[data-format]")];

  let release = null;
  const detectedArch = detectArch();
  let arch = detectedArch;

  function detectArch() {
    const reported = navigator.userAgentData?.architecture;
    if (reported) return /arm/i.test(reported) ? "aarch64" : "x86_64";
    return /aarch64|arm64|armv8/i.test(navigator.userAgent) ? "aarch64" : "x86_64";
  }

  function findAsset(format) {
    const extension = EXTENSIONS[format];
    const tokens = ARCH_TOKENS[arch];
    return release.assets.find((asset) => {
      // Artifacts are zipped by GitHub; a release asset may carry the suffix too.
      const name = asset.name.replace(/\.zip$/i, "").toLowerCase();
      return name.endsWith(extension) && tokens.some((token) => name.includes(token));
    });
  }

  function renderArch() {
    archButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.arch === arch));
    });
    archDescription.textContent = ARCH_DESCRIPTIONS[arch];
  }

  function renderRelease() {
    version.textContent = release.tag_name;
    version.hidden = false;
    releaseDate.textContent = `Released ${new Date(release.published_at).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    })}`;
    // The "git builds only" warning is obsolete once a tagged release exists.
    if (caution) caution.hidden = true;
  }

  function renderFormats() {
    let missing = 0;
    formatButtons.forEach((button) => {
      const asset = findAsset(button.dataset.format);
      if (!asset) {
        missing += 1;
        button.disabled = true;
        button.onclick = null;
        return;
      }
      button.disabled = false;
      button.onclick = () => {
        location.href = asset.browser_download_url;
      };
    });

    if (missing === 0) {
      notice.hidden = true;
      return;
    }

    notice.hidden = false;
    const link = `<a href="${release.html_url}">See the release page</a>`;
    notice.innerHTML = missing === formatButtons.length
      ? `No ${arch} packages in this release yet. ${link}.`
      : `Some ${arch} packages aren't available yet. ${link} for the rest.`;
  }

  function render() {
    renderArch();
    if (!release) return;
    renderRelease();
    renderFormats();
  }

  archButtons.forEach((button) => {
    button.addEventListener("click", () => {
      arch = button.dataset.arch;
      render();
    });
  });

  // Rendered once up front so switching arch never shifts the layout.
  if (detectedArch) {
    archNote.textContent = `Detected: ${detectedArch}`;
  } else {
    archNote.hidden = true;
  }

  render();

  fetch(endpoint, { headers: { Accept: "application/vnd.github+json" } })
    .then((response) => {
      // 404 means no stable release exists yet; keep the placeholder state.
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((data) => {
      if (!data || !data.tag_name) return;
      release = data;
      render();
    })
    .catch(() => {
      notice.hidden = false;
      notice.innerHTML =
        `Couldn't load releases right now. Try the ` +
        `<a href="https://github.com/${repo}/releases">releases page</a> ` +
        "or install from source.";
    });
})();
