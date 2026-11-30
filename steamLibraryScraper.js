(async function () {
    /* 1-click Steam Family Library scraper (no scrolling required) */
    const filename = 'steam_games.txt';

    function downloadTxt(games) {
        const blob = new Blob([games.join('\n')], { type: 'text/plain;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }

    function getTokenFromPage() {
        const cfg = document.getElementById('application_config');
        if (!cfg) return '';
        for (const attr of ['data-store_user_config', 'data-loyalty_webapi_token', 'data-userinfo']) {
            const raw = cfg.getAttribute(attr);
            if (!raw) continue;
            if (attr === 'data-loyalty_webapi_token') {
                const token = raw.replace(/^"|"$/g, '').trim();
                if (token) return token;
            }
            try {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.webapi_token) return parsed.webapi_token;
            } catch {}
        }
        return '';
    }

    async function scrapeViaSteamApi() {
        let token = getTokenFromPage();
        if (!token) {
            const res = await fetch('https://store.steampowered.com/pointssummary/ajaxgetasyncconfig', {
                credentials: 'include',
            });
            if (!res.ok) throw new Error('Failed to read Steam session token.');
            const json = await res.json();
            token = json?.data?.webapi_token || '';
        }
        if (!token) throw new Error('Please log into store.steampowered.com first.');

        const groupRes = await fetch(
            `https://api.steampowered.com/IFamilyGroupsService/GetFamilyGroupForUser/v1/?access_token=${encodeURIComponent(token)}`
        );
        if (!groupRes.ok) throw new Error('Failed to fetch Steam Family group.');
        const groupJson = await groupRes.json();
        const familyGroupId = groupJson?.response?.family_groupid;
        if (!familyGroupId || familyGroupId === '0') {
            throw new Error('No Steam Family group found on this account.');
        }

        const appsUrl = new URL('https://api.steampowered.com/IFamilyGroupsService/GetSharedLibraryApps/v1/');
        appsUrl.searchParams.set('access_token', token);
        appsUrl.searchParams.set('family_groupid', familyGroupId);
        appsUrl.searchParams.set('include_own', 'true');
        appsUrl.searchParams.set('include_excluded', 'true');
        appsUrl.searchParams.set('include_free', 'true');

        const appsRes = await fetch(appsUrl.toString());
        if (!appsRes.ok) throw new Error('Failed to fetch Steam Family library.');
        const appsJson = await appsRes.json();
        const apps = appsJson?.response?.apps || [];

        const seen = new Set();
        const games = [];
        for (const app of apps) {
            const name = typeof app?.name === 'string' ? app.name.trim() : '';
            if (!name) continue;
            const key = name.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                games.push(name);
            }
        }
        return games;
    }

    async function scrapeViaDomFallback() {
        const showAllButtons = document.querySelectorAll('button[data-action="ShowAll"]');
        for (const button of showAllButtons) {
            button.click();
            await new Promise((r) => setTimeout(r, 350));
        }

        const seen = new Set();
        const games = [];
        const collect = () => {
            let added = 0;
            document.querySelectorAll('div[data-key="hover div"] img[alt]').forEach((img) => {
                const name = (img.alt || '').trim();
                if (name && !seen.has(name.toLowerCase())) {
                    seen.add(name.toLowerCase());
                    games.push(name);
                    added += 1;
                }
            });
            return added;
        };

        collect();
        let idle = 0;
        while (idle < 3) {
            const prevHeight = document.documentElement.scrollHeight;
            window.scrollBy(0, Math.max(window.innerHeight, 1200));
            await new Promise((r) => setTimeout(r, 450));
            const added = collect();
            const atBottom = window.scrollY + window.innerHeight >= prevHeight - 40;
            idle = added === 0 && atBottom ? idle + 1 : 0;
        }
        return games;
    }

    console.log('Fetching Steam Family Library...');
    let games = [];
    try {
        games = await scrapeViaSteamApi();
        console.log(`Fetched ${games.length} games instantly via Steam API.`);
    } catch (err) {
        console.warn('API fetch unavailable, falling back to DOM scan:', err.message);
        games = await scrapeViaDomFallback();
    }

    if (games.length === 0) {
        console.warn('No games found. Make sure you are on Steam Family Library Management and logged in.');
        return;
    }

    console.log(`Finished scraping games. Total games found: ${games.length}`);
    downloadTxt(games);
})();
