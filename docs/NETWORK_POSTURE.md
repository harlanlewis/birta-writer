# Network posture: what Birta sends, on whose consent, and under what invariants

Status: a record of live behavior and directed work, not exploration.

This document owns the network and consent story: what ships today (`birta.network.enabled`, paste-unfurl, embeds, link cards, the GitHub and Linear connectors), and the directed design ahead of it (the rest of MAR-198's connector roster).

All of it is checkable. Where it describes shipped behavior it is a fact about the tree. Where it describes work MAR-198 has not reached, it is directed but unbuilt, and says so.

---

## 1. The escalation ladder

Every network capability sits on one rung. The rungs are ordered by what leaves the machine, which is the only ordering that matters to the privacy claim. Conflating them is how "we already do network things" becomes an argument for something categorically heavier.

| Rung | What leaves | Status | Examples |
|---|---|---|---|
| 0. Nothing | No outbound request at all | Shipped, and the default. `birta.network.enabled` ships `false`, and the Mac app's `networkEnabled` ships `false`; with it off neither makes an outbound request, and nothing but a person switches either on | Everything, out of the box |
| 0b. A URL you send yourself | Nothing, from Birta. It composes text and hands a URL to the host. The request is the user's browser or mail client, under their identity, against a draft they can still edit | Shipped | Send Feedback (`birta.sendFeedback`); following a link in a document; What's New (`birta.editor.openWhatsNew`); Ask Agent in the extension (`/ai`, `birta.editor.askAgent`), which hands one composed line to a shell command run as a child process or in a terminal, to the Chat view, or to the clipboard per `birta.agent.command`, and never to a model of its own; Birta Writer for Mac has no Ask Agent |
| 0c. The app asking about itself | Nothing about you or your documents. A GET to the project's own release host, and then the archive | Shipped, the Mac app's direct download only, on by default; the asked-for check rides no setting. The App Store build has no rung 0c | Birta Writer for Mac's update check, download and swap (`autoUpdate`) |
| 1. A URL you typed | The URL, to its own host | Shipped | Paste-unfurl; URL embed cards; link cards |
| 2. A URL and your credential | The URL and a per-provider token, to that provider's pinned hosts | Shipped for GitHub, Linear and Asana; every other provider directed, not built | GitHub repository, issue and pull-request cards; Linear issue cards; Asana task cards; Jira, Confluence and Figma still to come |
| 3. Your document content | The document itself, uploaded by Birta, to a destination Birta chose | Not decided, not designed, and gated on an open scope question | The publish loop (MAR-232). The Mac app's note in iCloud Drive is NOT this, and §1's own subsection argues why |

### Rung 1 today: three features, and only one of them writes to the file

Paste-unfurl contacts the host of the bare URL you pasted, and no other host, to read that page's title. It writes. The fetched title arrives as an offer at the link, and nothing changes in the file until the user accepts it; `birta.pasteUnfurl.autoApply` ships `false`, so acceptance is explicit.

URL embed cards contact the recognized provider's own pinned hosts, and ask that provider's own oEmbed endpoint for the title shown on the card's caption. They never write: a card is a rendering of the plain link already in the file. The metadata request is made extension-side, cached in memory for the session, and its URL is rebuilt from validated parts rather than taken from the document (invariant 6). The GitHub card asks `api.github.com` about the repository, issue or pull request its URL names; that read is anonymous unless the user has connected the service, and carries only the id the recognizer extracted.

Link cards contact the host of a web link that sits alone on its own line, and where it redirects the host it sends them to, each hop under the same guards, to read that page's Open Graph title and description, and show them as a quiet card in place of the link. They never write, and they fetch no image. The request goes through the same extension-side fetch as paste-unfurl, with the same guards (http(s) only on every hop, no private or link-local host, bounded in time and bytes), and is cached in memory for the session. This is the one rung-1 feature that ships off beneath the master switch (`birta.linkCards.enabled`), because unlike an embed card there is no provider recognizer bounding which hosts it can reach: any page a document links can be asked. A reader can also choose it per link from the block menu, in either direction, and that choice is presentation state beside the document, never bytes in it. That per-link choice is why the extension re-checks only the master switch for a link-card request where it re-checks both keys for paste-unfurl: the choice lives in the webview's own state, and a mirror of it posted by the same webview would prove nothing, so the master switch is the whole extension-side gate. A link a provider card recognizes but whose provider is switched off is left plain by the default and cards only on the reader's own choice.

### The same rung, on a second surface

Birta Writer for Mac makes rung-1 requests too, and the rung is what matters rather than the process making them: a URL the user typed goes to its own host and to where that host redirects, and nowhere else. The Mac app has no connectors, so nothing about rung 2 exists there at all. Rung 3 needs the paragraph below rather than a clause, because the Mac app can now keep its note in iCloud Drive.

Four differences from the extension. Three narrow what the extension does; the fourth is where the Mac app asks rather than defaults.

- **One switch, not four.** The Mac app has a single network preference, and with it off the app makes no outbound request of any kind. Embeds, link cards and paste-unfurl all ride it. There is no per-provider table because there are no provider cards to gate.

- **One switch, off, and nothing turns it on but a person.** The stored default is `false`, exactly as `birta.network.enabled` is, and no code path anywhere sets it to true: the first-run screen does not ask about the network at all, so there is no default-on to argue about and no install, new or old, reaches rung 1 without somebody moving that switch themselves. `Prefs.applyOnboardingDefaults` is where such a write would go, and its doc says why it must never grow one; `mac/scripts/measure.sh`'s onboarding arm asserts the absence on both a first launch and an existing install.
- **The guards are a second implementation, and are held to the first.** `mac/Sources/BirtaWriterCore/UrlGuard.swift` mirrors `src/utils/urlGuard.ts`, and `PageMetadataFetcher` mirrors the redirect, byte and time bounds around it. Neither language can import the other, so the cases live in `shared/__fixtures__/urlGuardCases.json` and both test suites read them: a rule enforced on one surface and not the other fails a test rather than becoming an exposure nobody compared. Add a case there, never in one suite. The content-security-policy is the third such pair, and it is the one that drifted before anybody compared it: the Mac app widened `img`, `frame`, `connect` and `media` to the whole of `https:` on the network opt-in, where the extension pins the provider hosts and grants connect and media nothing. It now restates those hosts as `EmbedHosts` in `mac/Sources/BirtaWriterCore/EmbedHosts.swift`, held to `EMBED_CSP_FRAME_HOSTS` and `EMBED_CSP_IMG_HOSTS` by `shared/__tests__/macCsp.test.ts`, and widens the same two directives the extension does and no others.
- **The embed caption is not fetched.** `resolveEmbedMeta` is answered with nothing, because it needs the provider recognizer and that table is not worth a second copy in Swift. The card renders without a fetched caption.

### The Mac app browsing Open VSX for a theme: asked for, to one host, carrying the words typed

The Appearance pane's Browse Open VSX… searches the Eclipse Foundation's registry (`open-vsx.org`) for theme extensions and, on Add, fetches the chosen one's VSIX and hands it to the same import a file from disk takes. Two requests, each made when a person opens the sheet (its first page, the category's most downloaded, with no search words), presses Return in the search field, or presses Add on a result, carrying the search words and the extension's name and nothing else: no document, no identifier, no setting. The search goes to the registry's host; the package goes to that host and to where it redirects the file, which today is the registry's own file host (`openvsx.eclipsecontent.org`), the same shape as the updater's archive following a release page. Nothing runs on a timer, and nothing rides the network switch, for the reason Check for Updates does not: pressing the button is the asking. `OpenVsx.swift` composes the search URL and reads the answer, and refuses a download URL that is not on the registry's own host, so the first hop never goes where a listing did not point; the redirect is the registry's to choose, and the one rule held over it is that it stays on https (`ThemeBrowser.RedirectGuard`). Open VSX rather than the Visual Studio Marketplace because that marketplace's terms admit only Microsoft's own products, where Open VSX has a public API; the popular themes are published to both, as this extension is.

### The Herdr mod fetching its renderer: once, after asking

The mod in `herdr/` draws with a browser engine it does not ship. The first document opened names the two hosts, `registry.npmjs.org` and `github.com`, and the size, and downloads only on a yes. The requests name package versions and nothing about the person or the document. `herdr/runtime` commits the lockfile and the engine's hashes, and an archive that does not match is refused (`herdr/src/install.ts`).

After that the pane makes no request of its own. Its page runs under a policy that admits only its own loopback server (`herdr/src/assetServer.ts`), so an image on the web is not fetched, a pasted address stays as pasted, the engine's spelling check is off where it would download a dictionary (everywhere but macOS), and a followed web link is handed to the system browser, which is rung 0b.

### The Mac app updating itself: a rung of its own, on by default, and unattended

The direct download of Birta Writer for Mac has no store behind it to update it, so the only way to get a fix has been to notice a release happened and run a shell script, which is a thing nobody does. `Prefs.autoUpdate` ships on: at launch, and every couple of hours while the app is running, it asks `api.github.com` what the newest release of this project is, and if it is newer than the running build, says so. Check for Updates, on either menu or in Settings or in the About window, makes that same request whatever the setting says, because pressing it is the asking, and it does not turn the setting on. That is the request a person makes rather than a timer, and it is not the only one: Install on Next Launch fetches the archive when it is pressed, on the same reasoning. The check repeats rather than running once per launch because the Mac app is a menu-bar app people leave running for weeks, so a launch-only check stops happening for exactly the people who use it most; the interval is `UpdatePolicy.recheckInterval`, and the timer does not raise a version you have declined until a newer one exists, so a shorter interval buys a fix that arrives sooner and not a second prompt. Pressing Check for Updates clears that decline, which is deliberate and is the only way back to an offer you said no to. With the setting on, the download follows the check on its own: the archive is fetched, verified against its published checksum and unpacked into the temporary directory, and nothing is replaced yet. That is a change from what shipped before, where nothing was fetched until somebody confirmed a sheet, and it is the whole of what the extra bytes buy: by the time anybody is asked, or the machine goes quiet, there is nothing left to wait for.

If the API returns HTTP 403 or 429, the app asks `github.com` for the headers of the project's latest release page. The redirect identifies the version. For a newer version the app checks the archive and checksum headers before offering the update. These requests follow GitHub's redirects to its release asset host (`release-assets.githubusercontent.com`) without asking for file contents.

Not over a connection somebody pays for by the byte. The automatic download is the one thing in this app that spends money without being asked, and a release lands most nights, so a Mac tethered to a phone would pay for one after another for something nobody requested. `NWPathMonitor`'s `isExpensive` (cellular or a hotspot) and `isConstrained` (Low Data Mode) both hold it off, and the check itself still runs, so the offer is still raised. The offer's own Restart button is deliberately not held to the same rule: somebody who presses it has asked, and Low Data Mode is a preference about background traffic rather than a refusal to ever update.

The rule the swap itself is built around is unchanged, and it is narrower than "never automatic" was: swapping the app somebody is TYPING INTO is not a thing to do behind them. That is a rule about the person at the keyboard, so a swap goes in on its own only where `UpdatePolicy.mayInstallUnattended` says every one of these holds: an update already staged, the setting still on, this version not one you declined, no offer on screen, and `UpdatePolicy.isUnattended` satisfied about the person, which is nothing unwritten in any buffer and nobody at this app: either it is not the frontmost application, or the machine has seen no input at all for `UpdatePolicy.unattendedIdle`. A window left on screen does not refuse on its own, because the relaunch puts it back. The idle time is read from the window server rather than from the app, because a menu-bar scratchpad is hidden nearly all the time and its own idea of idleness would call almost every session unattended. Every arm refuses on doubt, an unreadable idle time included, and a refusal costs nothing: the update stays staged and the next poll asks again a minute later. Where somebody IS there, the sheet still asks, and it now restarts into bytes that have already arrived. It is raised only while the app is in front, and waits for the next activation otherwise, because a sheet on a window of an app in the background bounces its Dock icon.

Two things follow that a reader should be able to check. An unattended swap reopens the app without activating it (`open -g`), and puts back the windows that were on screen without bringing them in front, so a person who walks away and comes back finds the front application they left. And it is not announced on screen: the next launch writes the version that went in, or a swap that did not, to the system log (`recordSilentUpdate`), because the app keeping itself current is nothing to act on. Declining a version suppresses both ways in and discards what was staged, so a no is an answer about that version and not only about the sheet.

It is 0c rather than rung 1, and the distinction is what leaves the machine. A rung-1 request carries a URL the user typed, which is content: it says what they are reading. This carries nothing of theirs. The request names the project, not the person; the response is a version number; no identifier is invented for it, and the app's own version reaches the host only as the ordinary shape of an HTTP request. The nearest existing neighbour is 0b, where Birta composes something and the user's own client sends it, and the difference from that is only that here Birta makes the request itself.

It deliberately does NOT ride `networkEnabled`, and that is the part worth arguing rather than assuming, because it is the first shipped behaviour where the Mac app makes a request with that switch off. The two are different consents. `networkEnabled` is about what happens to what you type: whether a link you pasted is fetched, whether an embed resolves. Updating is about the program. Riding one on the other would mean a person who wants no link previews also gets no fixes, which is not a trade anybody asked for and not one the switch's own wording offers.

Two limits keep it honest. It is the RELEASE build only (`AppFlavor.updatesItself`): a development build replacing itself would delete the change somebody installed it to look at. And the published checksum is checked before anything is written, with a release that published none refused rather than installed unverified. It proves the archive arrived intact and proves nothing about who built it, since both files come from the same place. A release is signed with Developer ID and notarized while the release job holds its signing secrets, but this path does not ask Gatekeeper about what it staged (`Updater.stage`), so the checksum is the whole of what it verifies.

### The Mac app's note in iCloud Drive: where it sits on the ladder, and why

The Mac app's `storeInICloud` setting, on by default where iCloud Drive is available, puts the default note at `iCloud Drive/Birta Writer/Birta Writer.md` instead of `~/Documents/Birta Writer/`. macOS then syncs that file, so the note's bytes leave the machine. This is the first shipped Birta behavior of which that is true by default, and it deserves to be argued rather than assumed, because rung 3's own examples name "any cloud or sync surface".

It is not rung 3, and the reason is the same one that puts Send Feedback on rung 0b rather than rung 1. Nothing leaves the machine *from Birta*. The Mac app opens a file in a folder in the user's own filesystem and writes to it with `write`, `fsync` and `rename`; it holds no credential, names no endpoint, and constructs no request. What syncs the folder is macOS, under the user's own iCloud account, exactly as it would if they had dragged any other file there.

The Mac app does make one explicit ask of iCloud, and it is worth naming rather than rounding to zero: on finding the note evicted, `Coordinator.readActiveNote` calls `FileManager.startDownloadingUbiquitousItem`. That is a request for a file the OS is already managing on the user's behalf, in the inbound direction, carrying no content and choosing no host. It sends nothing. Deliberately not a ubiquity container either (`ScratchpadLocation.iCloudDriveRoot`), which would need an entitlement and would hide the note under a container name. It is the ordinary iCloud Drive folder, visible in Finder, and the user can move the note out of it from Settings or from the title popover.

Rung 3 is a different thing wearing similar words. The publish loop (MAR-232) would have Birta choose the destination, hold the credential, decide who can read the result, and put document content on the wire under its own identity. None of those is true here, and the open scope question rung 3 is gated on is *who can see it*, which for a file in the user's own iCloud Drive has the same answer as every other file in it.

What is genuinely new, and is the reason this section exists rather than a table row, is the default. Every other network capability in this document ships off, and this one ships on where the service is available. The argument for it is that this is a file location rather than a request, and that a scratchpad which is the same note on every Mac is what most people want a scratchpad to be. The argument against is that "off by default" has been the whole shape of the posture. It is a switch in Settings, it says which location is in force underneath it, and turning it off moves the next write to `~/Documents/Birta Writer/`. Nothing is copied in either direction, so the choice never silently duplicates a note. A machine with iCloud Drive switched off never reaches any of this.

Paste-unfurl in the Mac app writes on the same terms as in the extension: the fetched title arrives as an offer, and auto-apply is left at its default of false, so nothing reaches the file until the user accepts it.

`shared/embedProviders.ts` enumerates the hosts an embed card can reach, and the same table generates the content-security-policy grants on both surfaces: directly in `src/webviewHtml.ts`, and through the Swift restatement in `EmbedHosts` for the Mac app.

### The Mac app's models: on the machine, and no request

Folder Overview's subjects can be named by Apple's on-device model (`OnDeviceSubjectNamer`, the `subjectNames` capability), on a Mac with Apple Intelligence turned on. It is on no rung of the ladder because nothing leaves the machine: `SystemLanguageModel` runs on the Mac, and the app makes no request to name anything. What the model is given is the least a name can be made from, each subject's note names and its commonest tags, and never a note's text (`SubjectNames.prompt`). The folder index's likeness pairs are the same kind of thing: NaturalLanguage's contextual embedding turns each note's title and the opening of its text into a vector on the Mac, with the model for the note's language, and the app compares them there (`NoteSimilarity`); no vector and no text leaves the machine. A language whose model macOS has not installed gets no vectors: the app never asks macOS to download one, since that would be a request nobody made. The extension has no such capability, and a hosted model in its place would be rung 3: the reader's note names, uploaded by Birta, to a destination Birta chose.

### The Mac App Store build: the same ladder, with rungs removed

The copy the Mac App Store installs is the same program as the direct download, run inside the App Sandbox, and `Distribution` (`mac/Sources/BirtaWriterCore/Distribution.swift`) reads which one it is off the sandbox at launch. For this document the difference is only subtraction: the store build makes no request the direct build does not make, and some the direct build makes it never does.

- No rung 0c. It never updates itself, so it never asks `api.github.com` about a release, on a timer or on request, and never fetches an archive. `Distribution.updatesItself(flavour:)` answers false, both of the updater's gates read it, and the update setting and Check for Updates are left out of the app rather than drawn disabled. The App Store updates it, under the store's terms and the person's own App Store settings.
- No iCloud Drive switch. The sandbox cannot see iCloud Drive's folder, so the default note lives in `~/Documents/Birta Writer/` as the sandbox resolves it, which is inside the app's own container and stays on the machine. A person can still choose iCloud Drive's folder as the notes Location, and then the subsection above applies unchanged: macOS syncs a file in a folder the person picked, and Birta sends nothing.
- Everything else is as described for the direct build. Rung 1 rides the one network switch, which ships off, and Browse Open VSX makes its requests only when somebody presses a button. The sandbox grants outbound connections (`com.apple.security.network.client` in `mac/Resources/BirtaWriter.store.entitlements`) and nothing more: no listening socket, and no file outside what the person hands over.

Apple is the one new party, and its traffic is not Birta's request. Installing and updating the app, and any crash reports or usage data a person has chosen in macOS to share with developers, pass between the Mac and Apple under the person's Apple Account. Birta Writer adds no code to that path and no identifier to it, so nothing on the ladder changes. What Apple passes on to the developer from it, aggregated, is a matter for the published privacy policy rather than for this document.

### Rung 0 includes diagram rendering, and that is not free by default

Mermaid, KaTeX, PlantUML, Graphviz and an SVG fence all render on this machine, with no request of any kind. For PlantUML that is a property worth stating explicitly, because the ordinary way to render it is the opposite: upstream PlantUML resolves `!theme <name>` and `!include <url>` over HTTP, and most editor integrations post the diagram source to a PlantUML server. Either would put *document content* on the wire, which is rung 3 (the rung that is not decided and not designed) rather than rung 1, no matter how routine it looks.

We took neither. The engine is a WebAssembly build compiled without its remote-fetch feature, bundled into the extension. A document containing `!theme spacelab` therefore fails closed with the engine's own "remote fetch disabled" and the user sees that as the diagram's error text. This is the useful invariant: a document cannot make the editor fetch anything by containing a diagram, whatever it contains, and whatever `birta.network.enabled` is set to. Pinned by `e2e/plantUmlRender`, which renders four diagrams, one of them explicitly asking for a remote theme, and asserts the page issued no request beyond its own bundle.

An SVG fence reaches that invariant a different way, and it is the one construct where the CSP is not the whole answer. There is no engine to compile the fetching out of: the fence holds markup the document author wrote, and `<image href>`, `<feImage href>` and a `url()` inside a paint or `style` attribute are all ways for that markup to name something remote. In the editor the CSP refuses every one of them. The exported HTML file has no CSP, so the reference is stripped at sanitize time instead (`webview/utils/sanitizeLoader.ts`); `<use>` and `<foreignObject>`, which can pull in a whole external document, are not stripped but dropped, because they are outside the sanitizer's SVG profile to begin with. What survives a reference is a `#fragment` or an embedded `data:` image, neither of which leaves the machine, and a link, because following it is the reader's own click. Pinned in both places: `e2e/svgRender` asserts the page issued no request beyond its own bundle, and `e2e/htmlExport` opens the exported file in a browser with nothing stopping it and asserts the same.

Inline HTML in a markdown body reaches that same sanitizer, and the strip is deliberately not scoped to the fence. `<img src="https://…">` and `style="background: url(https://…)"` are the same reference by another door, refused by the CSP in the editor and live in an exported file, and the style form is the one worth naming because it renders as nothing a reader would look at. Both are stripped now. The strip is surgical rather than blanket: a `style` attribute loses only the declaration naming the remote reference, so an author's CSS beside it survives, which is the same trade the escaping-property filter already makes. A remote `<a href>` is kept, in inline HTML exactly as in a fence. An ordinary markdown image needed no rule, and that asymmetry is what made inline HTML the outlier rather than this a new policy: a `![](https://…)` never reaches the exported file at all.

One CSP directive pays for this. The webview's `script-src` carries `'wasm-unsafe-eval'`, without which Blink refuses to compile the engine. It is not `'unsafe-eval'`: it permits WebAssembly compilation and nothing else, adds no script source (a nonce is still required to run anything), and grants no network reach: `default-src 'none'` still covers `connect-src`, so the webview cannot fetch. The engine is inlined into its own lazy chunk rather than fetched from `dist/` specifically so that stays true.

### Rungs 1 and 2 never upload document content

That is what makes rung 3 a category change rather than one more checkbox: publishing would need its own consent architecture, not one more toggle on this one. Rung 2 existing strengthens that rather than weakening it.

### Rung 2 is where identity enters

Not a Birta account, a third-party one. The distinction is real and worth defending, but "Birta has no auth" stopped being true the moment MAR-198 was directed.

#### Rung 2 today: two connectors, and four gates in front of each

GitHub and Linear are the connected services, and they sit on different rungs of the auth ergonomics ladder, which is why each gets its own account here.

GitHub authenticates through VS Code's own GitHub provider (`vscode.authentication.getSession`), which is the reason it could ship first: no application to register, no client secret to hide inside a distributed extension, and no token for the user to paste or for us to refresh. Connected, a GitHub repository, issue or pull-request link shows what its URL cannot know: the pull request's title and whether it merged, the issue's state, the repository's description and whether it is private.

Three gates sit in front of any GitHub request and all three must be open: `birta.network.enabled`, then `birta.embeds.enabled`, then `birta.embeds.providers.github`. A fourth, the connection itself, governs only whether a CREDENTIAL is attached. Without it the card is still built, from an anonymous read of public data, exactly as every other provider's card is; connecting is an upgrade rather than an entry fee, because a public repository's title is world-readable and asking for a grant to display it would be asking for more than the card spends.

The connection deserves its own sentence, because it is the part a reader would not guess. A VS Code GitHub session signed in for some other extension's sake is not consent for Birta to spend it: the connection is a record Birta writes when the user runs "Birta: Connect Service…" or clicks a card's connect affordance, and without that record no `authorization` header is built. Deleting it is what "Birta: Disconnect Service…" does.

Connecting has two tiers, and the default is the narrow one. The ordinary connect requests NO scopes at all, which GitHub documents as read-only access to public information; it reads exactly what an anonymous request reads, and buys only a rate limit (5,000 requests an hour against the anonymous 60, which is keyed on your IP address and shared with everything else on it). The second tier is opt-in and exists for private repositories, where GitHub offers no read-only grant of any kind: `repo` necessarily permits writes, the picker says so in the row before the user chooses it, and Birta only ever reads. A card that is not visible to whoever asked shows the connect offer rather than an error, because a wider grant is the one thing that might change the answer.

A card that cannot be built says which of the three reasons applies, because only two of them are worth acting on: never connected, a grant the provider no longer honours, or a request that failed. It never degrades to a blank card. `src/__tests__/connectorService.test.ts` pins the gates, the states, and the rule that no reply crossing to the webview may contain the credential; `src/__tests__/fetchCard.test.ts` pins the pinned-host and redirect behavior at the one site that attaches a token.

Linear is the second connector and the first on OAuth with PKCE, which is the rung for a provider VS Code has no auth for. Connecting opens Linear's own consent page in the browser, and the grant comes back to `vscode://birtalabs.birta-writer/auth/linear` through the extension's URI handler. There is no client secret anywhere: a public client has none by construction, and the code verifier takes its place, minted per attempt, held in memory, spent once. That is what lets this ship inside a distributed extension without a hosted broker holding secrets on everyone's behalf, which MAR-198 refuses outright.

That callback is a URL anything on the machine can ask VS Code to open, so it is treated as hostile: an attempt must be in flight, its `state` must match in constant time, and it must not have expired. The attempt is consumed before any of that is answered, so a code can be offered once and a replay finds nothing waiting. Without the `state` check, somebody able to open a URL here could hand Birta their authorization code and connect this editor to their account.

Linear differs from GitHub in one way a reader would otherwise have to infer, and `ConnectorSpec.anonymousReads` is where it is written down: Linear's API is authenticated in full, so there is no anonymous card to build. Until the user connects, Birta asks Linear nothing at all and the card says so. This is not a smaller version of GitHub's behavior but the opposite one, and it is the better-behaved of the two: an unconnected Linear link puts no issue id on the wire, where an unconnected GitHub link does send the repository and number it names.

Linear requests `read` and nothing else, which is its whole read surface and its narrowest one; it has no write scope in any tier Birta asks for. The token endpoint is `api.linear.app`, which is the only host Linear's credential may be sent to. `linear.app` serves the consent page and is opened in a browser rather than fetched, so it is deliberately not on that list.

Pasted personal access tokens are the third rung, and Asana is the provider behind them. Asana's OAuth is a confidential-client flow, and a client secret shipped inside a distributed extension is not a secret, so a personal access token is the whole of what Asana offers a program running on the user's machine: the rung is the provider's choice rather than ours. Birta opens Asana's own instructions, takes the token in a masked box, checks it with one call before recording anything, and keeps it in SecretStorage. The box states what the token covers, because a personal access token carries whatever the account can do and Asana issues no read-only kind; saying "read-only" without that would describe Birta's code rather than the grant. `app.asana.com` is the one host the credential may reach, and Asana's API answers nothing without it, so an unconnected card asks Asana nothing at all rather than trading the document's task ids for a 401.

Jira, Confluence and Figma are still to come, and Atlassian is the case invariant 8 was written for: it waits, and it waits on Atlassian rather than on us. Both rungs it could arrive on are closed, for different reasons, and neither is a design we are missing.

Its OAuth would pin perfectly. Under 3LO the credential-bearing hosts are `auth.atlassian.com` and `api.atlassian.com`, with the tenant in the path rather than in the host, so the exact-host rule would hold with nothing added to this seam. What closes it is client authentication: Atlassian's authorization server advertises only `client_secret_basic` and `client_secret_post`, with RFC 8414's `none` absent, so there is no public client and the token exchange needs a secret that a distributed extension cannot hold. PKCE exists there as a challenge method and not as a substitute for that secret. The request for one is open and unimplemented on Atlassian's own tracker as ECO-283.

Its API token is user-supplied and so would be shippable, but it is sent to `<site>.atlassian.net`, a host per customer, which is exactly what the exact-host rule cannot express. Widening that rule to a suffix match would hand a credential to any tenant a document happened to name, which is the shape invariant 6 forbids. It would also need a per-spec credential encoding, since Atlassian authenticates a token with HTTP Basic rather than a bearer.

So the thing to watch is ECO-283. If Atlassian ships a public client, Atlassian becomes an ordinary `oauth-pkce` row against two fixed hosts and needs no new mechanism at all, which is why no work has been done on admitting a user-supplied host into the allowlist.

### Rung 0b is a rung, not a footnote

It looks like network activity to a user watching their browser open, and it is not network activity by Birta. Keeping it separate is what lets the claim stay literally true: with `birta.network.enabled` off, the extension makes no outbound request, and a feedback report or a followed link does not falsify that.

It also names the line that must not be crossed. The moment Birta itself `fetch`es the report instead of composing a URL, it is a different product with a different promise.

### Telemetry, and why the feedback command is not it

The distinction is not consent. It is who makes the request, and who can see what it says.

| | Telemetry | Rung 0b (Send Feedback) |
|---|---|---|
| Initiates | The software, continuously | The user, once, deliberately |
| Payload | Whatever the vendor chose | Exactly what they typed, and they read all of it |
| Visible before sending | No | It is the form they are looking at |
| Identity | Install or device ID | None, or their own GitHub account or mail address, by their choice |
| Default | On, with an opt-out | Absent until invoked |
| Network actor | The software | The user's browser |

Four invariants keep it on that side of the line. All four are enforced in `src/feedback/sendFeedback.ts` and pinned by `src/__tests__/sendFeedback.test.ts`.

10. It never solicits. No prompt, no nag, no after-N-days toast, no rating request. The command is reachable from the palette and nowhere else. Solicitation is what turns opt-in back into telemetry, and a "quick survey?" popup would breach this rung as surely as a `fetch` would.
11. Document content, file paths, and workspace names never enter the payload, by construction, because the composer is never given them. Settings are reported by key. A value is included only when its shape proves it cannot carry a path or a sentence (`isReportableValue` in `compose.ts`), and anything else reads "customized".
12. The clipboard is always offered, so the whole feature works with no browser, no account, and no network of any kind. It is also the fallback for the other two destinations: if a draft cannot be opened, or the report was too long to fit in a URL, the full text is copied there and Birta says so. It is not written when a destination the user chose worked, because copying every time would silently destroy whatever they had on their clipboard.
13. Nothing opens unannounced, and no destination costs more than it says. The last step names each destination and what it asks of the user: a GitHub issue needs a GitHub account, mail needs none, the clipboard needs nothing at all. Someone without a GitHub account learns that here, rather than at a login wall holding the report they just wrote.

---

## 2. The invariants

These come from shipped work (MAR-179, MAR-199) and from MAR-198's directed design. They are stated here once so that no future capability re-derives them, and so a new surface knows what it must re-provide.

### Consent

1. Layered, and the outermost layer ships off: master network switch, then capability toggle (embeds, unfurl, link cards), then per-provider, then per-service connect. Only the master ships off, with one capability that also does: `birta.pasteUnfurl.enabled` and `birta.embeds.enabled` both ship on, beneath it, so turning the master on makes both live at once and each is then turned off individually, while `birta.linkCards.enabled` ships off because its fetch is not bounded to a provider's hosts. The default-quiet guarantee rests on the master alone. A master gates its children and never overwrites them, so re-enabling restores prior child choices. That is the proofreading-switch contract.
2. Consent belongs to the user, not the repo. Every consent key is `"scope": "application"`, so a workspace `settings.json` cannot flip it. Shipped and enforced (MAR-199), and pinned by `shared/__tests__/settingsScope.test.ts`.
3. Disabled costs nothing: no scan, no lazy chunk loaded, no resolver call. A feature the user turned off is not merely inert, it is absent.

### Data

4. Render-only. Fetched data is decoration, and is never written into the markdown file. The one deliberate exception is paste-unfurl, which writes a title by explicit user action and ships `autoApply: false`.
5. No aggregators, no third-party middlemen. Each provider is contacted directly at its own pinned hosts, never iframely or microlink or embed.ly. This is what keeps the enumeration of who Birta talks to short and legible.
6. No confused-deputy fetches. A URL in a document must never cause a credential-bearing request to an arbitrary host. Provider recognition is pure and unit-tested, unrecognized URLs get nothing, and credentials are not carried across redirects. The embed-metadata fetch goes further. The document's URL string only selects a provider: the outgoing request is rebuilt entirely from validated parts (`shared/embedProviders.ts`, taking kind plus extracted id to a canonical URL to a pinned oEmbed endpoint). Redirects are never followed (`redirect: "manual"`, and any 3xx fails). The same shared table generates the webview CSP's host grants, so the allowlist cannot drift from the recognizer.

### Credentials (rung 2)

7. In the OS keychain, never in settings. `SecretStorage`, never `settings.json`, never settings sync, never the webview. The webview is the least-trusted surface, because it renders third-party content. Enforced in `src/connectors/`, whose only value crossing the messaging boundary is a card payload with no field a token could occupy.
8. No hosted auth broker. A relay holding client secrets or proxying tokens would contradict "nothing leaves your machine". If a provider cannot be done with a public client (PKCE) or a user-supplied token, it waits.
9. Minimal read-only scopes, and no credential at all where none is needed. A public resource is read anonymously; the default connect asks for an empty scope set. A broader grant is requested only when the user picks the tier that needs it, and where a provider offers no read-only form of that grant the picker says so in the row before they choose. GitHub is such a case: no OAuth scope reads a private repository without also permitting writes.
14. Per-provider connect is a record Birta writes, not a session it finds. A credential the host already holds for another purpose is not consent, so a connector answers `locked` until the user connects it here. (Numbered from 14 because the numbering is one shared space across this document, and the telemetry invariants took 10 through 13.)
15. Cards are cached in memory for the session and never written to disk. Persisting private card data to workspace or global state is a real privacy decision, and it is deferred rather than made by accident.

---

## 3. The open question: none of this ports

Every mechanism above that handles a credential is VS Code's:

- `SecretStorage`, which is Electron `safeStorage`, OS-keychain-backed, and which holds every connection record
- `registerUriHandler`, which would serve the `vscode://BirtaLabs.birta-writer/auth/{provider}` OAuth callback (not built: no provider needs it yet)
- `vscode.authentication.getSession`, the built-in GitHub provider, which is why GitHub's rung 2 shipped first and cost nothing
- `"scope": "application"`, the guarantee that a shared workspace config cannot flip a consent key

None of these has an analog on Tauri, Capacitor, iPadOS, or the web, so any surface beyond VS Code inherits three pieces of work that no host-adapter design has costed: a keychain, a callback-URL scheme, and a consent-scope guarantee. Invariant 2 in particular has no obvious reimplementation off VS Code, because application scope is a VS Code settings concept.

That is the live question, and it is a column the persistence contract ([`PERSISTENCE.md`](PERSISTENCE.md)) names and does not yet hold: credentials are a host's to provide, and no ticket carries them for a host that is not VS Code.

---

## Tracking

MAR-198 (connector foundation: the seam and GitHub shipped, the rest of the roster open), MAR-186 (provider roadmap), MAR-179 and MAR-199 (the shipped consent ladder and its application scope, both Done), MAR-232 (rung 3, gated). The open portability question (a keychain, a callback route and consent scope off VS Code) has no ticket; [`PERSISTENCE.md`](PERSISTENCE.md) names it as the credentials column it does not yet hold, and MAR-225's capability taxonomy records it as its known gap.
