// Populates the download cards from GitHub releases.
// Stable is the latest full release, nightly is the newest pre-release.
(() => {
  const cards = [...document.querySelectorAll("[data-releases]")];
  if (!cards.length) return;

  const repo = cards[0].dataset.repo;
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
    msi: ".msi",
    zip: ".zip",
  };
  const ARCH_DESCRIPTIONS = {
    x86_64: "Most desktops and laptops.",
    aarch64: "Some laptops and mobile devices.",
  };
  const CHANNEL_DESCRIPTIONS = {
    stable: "Tagged releases.",
    nightly: "Pre-release builds.",
  };

  const channelDescription = document.querySelector("[data-channel-description]");
  const channelButtons = [...document.querySelectorAll("[data-channel]")];

  // undefined: loading, null: no release for this channel.
  const releases = { stable: undefined, nightly: undefined };
  const failed = { stable: false, nightly: false };
  let channel = "stable";
  const detectedArch = detectArch();

  // Each card carries its own architecture picker state.
  const views = cards.map((card) => {
    const releaseDate = card.querySelector("[data-release-date]");
    const notice = card.querySelector("[data-notice]");
    return {
      card,
      version: card.querySelector("[data-version]"),
      releaseDate,
      notice,
      placeholderDate: releaseDate ? releaseDate.textContent : "",
      placeholderNotice: notice ? notice.innerHTML : "",
      archButtons: [...card.querySelectorAll("[data-arch]")],
      archDescription: card.querySelector("[data-arch-description]"),
      archNote: card.querySelector("[data-arch-note]"),
      formatButtons: [...card.querySelectorAll("[data-format]")],
      arch: detectedArch,
    };
  });

  function detectArch() {
    const reported = navigator.userAgentData?.architecture;
    if (reported) return /arm/i.test(reported) ? "aarch64" : "x86_64";
    return /aarch64|arm64|armv8/i.test(navigator.userAgent) ? "aarch64" : "x86_64";
  }

  function findAsset(release, format, arch) {
    const extension = EXTENSIONS[format];
    const tokens = ARCH_TOKENS[arch];
    if (!extension || !tokens) return undefined;
    return release.assets.find((asset) => {
      const name = asset.name.toLowerCase();
      return name.endsWith(extension) && tokens.some((token) => name.includes(token));
    });
  }

  function renderArch(view) {
    view.archButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.arch === view.arch));
    });
    if (view.archDescription) {
      view.archDescription.textContent = ARCH_DESCRIPTIONS[view.arch];
    }
  }

  function renderChannel() {
    channelButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.channel === channel));
    });
    if (channelDescription) {
      channelDescription.textContent = CHANNEL_DESCRIPTIONS[channel];
    }
  }

  function disableFormats(view) {
    view.formatButtons.forEach((button) => {
      button.disabled = true;
      button.onclick = null;
    });
  }

  // A card may not have a notice element; status messages are optional.
  function setNotice(view, html) {
    if (!view.notice) return;
    view.notice.innerHTML = html;
    view.notice.hidden = false;
  }

  function clearNotice(view) {
    if (view.notice) view.notice.hidden = true;
  }

  function renderPlaceholder(view) {
    if (view.version) view.version.hidden = true;
    if (view.releaseDate) view.releaseDate.textContent = view.placeholderDate;
    setNotice(view, view.placeholderNotice);
    disableFormats(view);
  }

  function renderEmpty(view) {
    if (channel !== "nightly") {
      renderPlaceholder(view);
      return;
    }
    disableFormats(view);
    if (view.version) view.version.hidden = true;
    if (view.releaseDate) view.releaseDate.textContent = "No nightly builds yet.";
    setNotice(
      view,
      "No nightly builds are published yet. " +
      `<a href="https://github.com/${repo}/releases">Watch the releases page</a>.`
    );
  }

  function renderError(view) {
    disableFormats(view);
    if (view.version) view.version.hidden = true;
    if (view.releaseDate) view.releaseDate.textContent = view.placeholderDate;
    setNotice(
      view,
      "Couldn't load releases right now. Try the " +
      `<a href="https://github.com/${repo}/releases">releases page</a> ` +
      "or install from source."
    );
  }

  function renderRelease(view, release) {
    if (view.version) {
      view.version.textContent = release.tag_name;
      view.version.hidden = false;
    }
    if (!view.releaseDate) return;
    const date = new Date(release.published_at ?? release.created_at);
    view.releaseDate.textContent = `Released ${date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    })}`;
  }

  function renderFormats(view, release) {
    let missing = 0;
    view.formatButtons.forEach((button) => {
      const asset = findAsset(release, button.dataset.format, view.arch);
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
      clearNotice(view);
      return;
    }

    const link = `<a href="${release.html_url}">See the release page</a>`;
    setNotice(
      view,
      missing === view.formatButtons.length
        ? `No ${view.arch} packages in this release yet. ${link}.`
        : `Some ${view.arch} packages aren't available yet. ${link} for the rest.`
    );
  }

  function renderView(view) {
    renderArch(view);
    if (failed[channel]) {
      renderError(view);
      return;
    }
    const release = releases[channel];
    if (release === undefined) {
      renderPlaceholder(view);
    } else if (release === null) {
      renderEmpty(view);
    } else {
      renderRelease(view, release);
      renderFormats(view, release);
    }
  }

  function render() {
    renderChannel();
    views.forEach(renderView);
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

  views.forEach((view) => {
    view.archButtons.forEach((button) => {
      button.addEventListener("click", () => {
        view.arch = button.dataset.arch;
        renderView(view);
      });
    });

    // Rendered once up front so switching arch never shifts the layout.
    if (!view.archNote) return;
    if (detectedArch) {
      view.archNote.textContent = `Detected: ${detectedArch}`;
    } else {
      view.archNote.hidden = true;
    }
  });

  channelButtons.forEach((button) => {
    button.addEventListener("click", () => {
      channel = button.dataset.channel;
      render();
    });
  });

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
