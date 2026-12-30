// Populates the Linux download card from GitHub releases.
// Stable is the latest full release, nightly is the newest pre-release.
(() => {
  const card = document.querySelector("[data-releases]");
  if (!card) return;

  const repo = card.dataset.repo;
  const api = `https://api.github.com/repos/${repo}/releases`;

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
  const CHANNEL_DESCRIPTIONS = {
    stable: "Tagged releases.",
    nightly: "Pre-release builds.",
  };

  const version = card.querySelector("[data-version]");
  const releaseDate = card.querySelector("[data-release-date]");
  const notice = card.querySelector("[data-notice]");
  const archDescription = document.querySelector("[data-arch-description]");
  const archNote = document.querySelector("[data-arch-note]");
  const channelDescription = document.querySelector("[data-channel-description]");
  const archButtons = [...document.querySelectorAll("[data-arch]")];
  const channelButtons = [...document.querySelectorAll("[data-channel]")];
  const formatButtons = [...card.querySelectorAll("[data-format]")];
  const placeholderDate = releaseDate.textContent;
  const placeholderNotice = notice ? notice.innerHTML : "";

  // undefined: loading, null: no release for this channel.
  const releases = { stable: undefined, nightly: undefined };
  const failed = { stable: false, nightly: false };
  let channel = "stable";
  const detectedArch = detectArch();
  let arch = detectedArch;

  function detectArch() {
    const reported = navigator.userAgentData?.architecture;
    if (reported) return /arm/i.test(reported) ? "aarch64" : "x86_64";
    return /aarch64|arm64|armv8/i.test(navigator.userAgent) ? "aarch64" : "x86_64";
  }

  function findAsset(release, format) {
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

  function renderChannel() {
    channelButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.channel === channel));
    });
    channelDescription.textContent = CHANNEL_DESCRIPTIONS[channel];
  }

  function disableFormats() {
    formatButtons.forEach((button) => {
      button.disabled = true;
      button.onclick = null;
    });
  }

  // The card may not have a notice element; status messages are optional.
  function setNotice(html) {
    if (!notice) return;
    notice.innerHTML = html;
    notice.hidden = false;
  }

  function clearNotice() {
    if (notice) notice.hidden = true;
  }

  function renderPlaceholder() {
    version.hidden = true;
    releaseDate.textContent = placeholderDate;
    setNotice(placeholderNotice);
    disableFormats();
  }

  function renderEmpty() {
    if (channel !== "nightly") {
      renderPlaceholder();
      return;
    }
    disableFormats();
    version.hidden = true;
    releaseDate.textContent = "No nightly builds yet.";
    setNotice(
      "No nightly builds are published yet. " +
      `<a href="https://github.com/${repo}/releases">Watch the releases page</a>.`
    );
  }

  function renderError() {
    disableFormats();
    version.hidden = true;
    releaseDate.textContent = placeholderDate;
    setNotice(
      "Couldn't load releases right now. Try the " +
      `<a href="https://github.com/${repo}/releases">releases page</a> ` +
      "or install from source."
    );
  }

  function renderRelease(release) {
    version.textContent = release.tag_name;
    version.hidden = false;
    const date = new Date(release.published_at ?? release.created_at);
    releaseDate.textContent = `Released ${date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    })}`;
  }

  function renderFormats(release) {
    let missing = 0;
    formatButtons.forEach((button) => {
      const asset = findAsset(release, button.dataset.format);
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
      clearNotice();
      return;
    }

    const link = `<a href="${release.html_url}">See the release page</a>`;
    setNotice(missing === formatButtons.length
      ? `No ${arch} packages in this release yet. ${link}.`
      : `Some ${arch} packages aren't available yet. ${link} for the rest.`);
  }

  function render() {
    renderArch();
    renderChannel();
    if (failed[channel]) {
      renderError();
      return;
    }
    const release = releases[channel];
    if (release === undefined) {
      renderPlaceholder();
    } else if (release === null) {
      renderEmpty();
    } else {
      renderRelease(release);
      renderFormats(release);
    }
  }

  function getJson(url) {
    return fetch(url, { headers: { Accept: "application/vnd.github+json" } }).then((response) => {
      // A 404 means the channel has no release yet.
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    });
  }

  function loadChannel(name, request) {
    request
      .then((release) => {
        releases[name] = release;
        if (channel === name) render();
      })
      .catch(() => {
        failed[name] = true;
        if (channel === name) render();
      });
  }

  archButtons.forEach((button) => {
    button.addEventListener("click", () => {
      arch = button.dataset.arch;
      render();
    });
  });

  channelButtons.forEach((button) => {
    button.addEventListener("click", () => {
      channel = button.dataset.channel;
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

  loadChannel(
    "stable",
    getJson(`${api}/latest`).then((data) =>
      data && data.tag_name && !data.draft && !data.prerelease ? data : null,
    ),
  );
  loadChannel(
    "nightly",
    getJson(`${api}?per_page=100`).then((list) => {
      if (!Array.isArray(list)) return null;
      return list.find((release) => !release.draft && release.prerelease) ?? null;
    }),
  );
})();
