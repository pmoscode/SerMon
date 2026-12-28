# Changelog

## [1.2.1-rc.1](https://github.com/pmoscode/SerMon/compare/v1.2.0...v1.2.1-rc.1) (2026-12-28)


### Bug Fixes

* **helper:** do not report a run that just ended as lost (V1.1-18) ([#74](https://github.com/pmoscode/SerMon/issues/74)) ([3f748b5](https://github.com/pmoscode/SerMon/commit/3f748b59e6c6a2291c6e3690ffc5ec1040cac3c2))

## [1.2.0](https://github.com/pmoscode/SerMon/compare/v1.2.0-rc.2...v1.2.0) (2026-12-28)


### Bug Fixes

* **release:** ship the candidates of 1.2.0 as 1.2.0 ([#71](https://github.com/pmoscode/SerMon/issues/71)) ([0f52d05](https://github.com/pmoscode/SerMon/commit/0f52d05704ef963f8c49d771ce6303252c4ebdd9))

## [1.2.0-rc.2](https://github.com/pmoscode/SerMon/compare/v1.2.0-rc.1...v1.2.0-rc.2) (2026-12-24)


### Features

* alerts as rows by rule, acknowledged together, and each node once in the fleet (V1.1-16) ([#67](https://github.com/pmoscode/SerMon/issues/67)) ([c998037](https://github.com/pmoscode/SerMon/commit/c9980377acf39dfca3ec618e08cd91b3279e8489))
* **web:** group dense pages into sections and filter bars (V1.1-12) ([#63](https://github.com/pmoscode/SerMon/issues/63)) ([c58618c](https://github.com/pmoscode/SerMon/commit/c58618c4baa8cf2c9cf6771c056f5edaf96cb9db))
* **web:** indigo as primary colour, tokens for states, one look for buttons (V1.1-14) ([#65](https://github.com/pmoscode/SerMon/issues/65)) ([3e196e6](https://github.com/pmoscode/SerMon/commit/3e196e6c9db1427057ec3478173d43b2a567a4b8))
* **web:** keep the filters of fleet and alerts in the URL (V1.1-15) ([#66](https://github.com/pmoscode/SerMon/issues/66)) ([d091042](https://github.com/pmoscode/SerMon/commit/d0910427f5c7dc61b80647a133e4b905e61d05b4))
* **web:** one page per group, muting in one place, clear names, slim node header (V1.1-17) ([#68](https://github.com/pmoscode/SerMon/issues/68)) ([57a9e99](https://github.com/pmoscode/SerMon/commit/57a9e994ed02d9196ca55b19885b479abafe8b2e))
* **web:** show busy actions and refresh background state (V1.1-10) ([#60](https://github.com/pmoscode/SerMon/issues/60)) ([276677a](https://github.com/pmoscode/SerMon/commit/276677a77375551cb93bdde05946b8522f9b7f26))
* **web:** show values under the pointer in every chart (V1.1-11) ([#61](https://github.com/pmoscode/SerMon/issues/61)) ([868f104](https://github.com/pmoscode/SerMon/commit/868f1046a2ade5d4e740da7341ba0ef274c136f1))


### Bug Fixes

* **web:** fit narrow screens, keep the tab in the URL, local time in alerts (V1.1-13) ([#64](https://github.com/pmoscode/SerMon/issues/64)) ([bbdc684](https://github.com/pmoscode/SerMon/commit/bbdc684aaaed420a002b753ec4a86c7511431f51))

## [1.2.0-rc.1](https://github.com/pmoscode/SerMon/compare/v1.1.1...v1.2.0-rc.1) (2026-12-21)


### Features

* nodes with online windows (V1.1-02) ([#55](https://github.com/pmoscode/SerMon/issues/55)) ([dee1482](https://github.com/pmoscode/SerMon/commit/dee148237c88c1a3df59bfca35817988be9cec7f))


### Bug Fixes

* **deploy:** hand TimescaleDB jobs of superusers to the database owner ([#54](https://github.com/pmoscode/SerMon/issues/54)) ([1f2ed78](https://github.com/pmoscode/SerMon/commit/1f2ed78b4c5f010f27eafb3ed2077cb7b4448d47))
* **deploy:** make the TimescaleDB scheduler reload the handed-over jobs ([#57](https://github.com/pmoscode/SerMon/issues/57)) ([e5ce419](https://github.com/pmoscode/SerMon/commit/e5ce419f9d1ab166dfa44a0927980e2753792e80))

## [1.1.1](https://github.com/pmoscode/SerMon/compare/v1.1.0...v1.1.1) (2026-12-16)


### Bug Fixes

* **release:** ship the changes of 1.1.0 as 1.1.1 ([#51](https://github.com/pmoscode/SerMon/issues/51)) ([487c420](https://github.com/pmoscode/SerMon/commit/487c420d38147ea12eeee879b81a0f84a69b01d1))

## [1.1.0](https://github.com/pmoscode/SerMon/compare/v1.0.0...v1.1.0) (2026-12-16)


### Features

* **modules:** watch chosen Docker containers (V1.1-06) ([#47](https://github.com/pmoscode/SerMon/issues/47)) ([a0ed953](https://github.com/pmoscode/SerMon/commit/a0ed9535c1152e2bf0201136893379a66a46d4a4))
* **updates:** show what is under way on a node's update page ([#48](https://github.com/pmoscode/SerMon/issues/48)) ([0f8f7f5](https://github.com/pmoscode/SerMon/commit/0f8f7f5deb7861d48f45ac4779151ca1cc61f5aa))
* **web:** explain the ntfy topic and offer a random one (V1.1-08) ([#46](https://github.com/pmoscode/SerMon/issues/46)) ([c92031f](https://github.com/pmoscode/SerMon/commit/c92031f84bc2ed9d9b817cac72de90fc8af67153))
* **web:** readable charts with many lines ([#37](https://github.com/pmoscode/SerMon/issues/37)) ([8f5ea48](https://github.com/pmoscode/SerMon/commit/8f5ea48a18d6692f1f0160f25a4c6e55c3aa14b4))
* **web:** show when charts load new data (V1.1-04) ([#45](https://github.com/pmoscode/SerMon/issues/45)) ([edee579](https://github.com/pmoscode/SerMon/commit/edee5791e87a6483bc7bf4480ec65ce6b05a7ea6))


### Bug Fixes

* **agent:** no module hints for services in other containers (V1.1-07) ([#44](https://github.com/pmoscode/SerMon/issues/44)) ([ba4971b](https://github.com/pmoscode/SerMon/commit/ba4971b92df84c1de764c676a3cccb7914695431))
* **deps:** update agent (rust) dependencies ([#39](https://github.com/pmoscode/SerMon/issues/39)) ([50517c1](https://github.com/pmoscode/SerMon/commit/50517c14108c4dcf46107879e7d7180e668212f5))
* **deps:** update server (go) dependencies ([#41](https://github.com/pmoscode/SerMon/issues/41)) ([95cb7b8](https://github.com/pmoscode/SerMon/commit/95cb7b84e4d1e6d35bb88ae6f332ca6f04c2b96c))


### Miscellaneous

* release 1.1.0 ([#49](https://github.com/pmoscode/SerMon/issues/49)) ([9ce69f9](https://github.com/pmoscode/SerMon/commit/9ce69f9c3117b940e96eca168f1bc378f83534ed))

## [1.0.0](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.10...v1.0.0) (2026-12-11)


### Bug Fixes

* **deps:** Go 1.27.5 ([fa95dd3](https://github.com/pmoscode/SerMon/commit/fa95dd34e8263a029af57df7219d3896092c58e5))


### Miscellaneous

* release 1.0.0 ([6972e14](https://github.com/pmoscode/SerMon/commit/6972e147e3f46614399047eb37ba35018e167dff))

## [1.0.0-rc.10](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.9...v1.0.0-rc.10) (2026-12-10)


### Bug Fixes

* **deps:** serde_json 1.0.157 ([fee7c8c](https://github.com/pmoscode/SerMon/commit/fee7c8cb31b91c71fdcd139a9285306ba9eea428))
* **deps:** update agent (rust) dependencies ([#27](https://github.com/pmoscode/SerMon/issues/27)) ([d42fa73](https://github.com/pmoscode/SerMon/commit/d42fa73a415073b096b19fd290a04aebb39f42ae))
* **deps:** update web dependencies ([#29](https://github.com/pmoscode/SerMon/issues/29)) ([494311b](https://github.com/pmoscode/SerMon/commit/494311bc4efd5e7bcb2964cd3b814fce9ca96047))

## [1.0.0-rc.9](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.8...v1.0.0-rc.9) (2026-12-07)


### Bug Fixes

* **release:** bind the image digest to the approval ([0d22a0f](https://github.com/pmoscode/SerMon/commit/0d22a0f45da39bed9eb75eb958c6585fddbb39cf))
* **release:** no A && B || C in the release scripts ([617d28d](https://github.com/pmoscode/SerMon/commit/617d28d2bbc40d44bd86a88ad1d6f8ea9fd90db9))

## [1.0.0-rc.8](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.7...v1.0.0-rc.8) (2026-12-07)


### Bug Fixes

* **server:** update alerts do not fail the health check of a rollout ([bd5f22b](https://github.com/pmoscode/SerMon/commit/bd5f22b1a569876823947c56afe8a950237eb1ae))

## [1.0.0-rc.7](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.6...v1.0.0-rc.7) (2026-12-06)


### Features

* **web:** show the server version at the bottom of the sidebar ([0fab6b5](https://github.com/pmoscode/SerMon/commit/0fab6b535a84b53ec60e4deaf9addc0b4b8f1d0c))


### Bug Fixes

* **server:** a run keeps the time it was first sent ([59de333](https://github.com/pmoscode/SerMon/commit/59de333209b75a4855ac376f476d36964143538b))
* **web:** load the server version after the first paint ([7fbe490](https://github.com/pmoscode/SerMon/commit/7fbe4907bc7e3a5b2814ebe104f82d0267935f48))

## [1.0.0-rc.6](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.5...v1.0.0-rc.6) (2026-12-05)


### Bug Fixes

* **server:** record a run as sent before sending it ([c1ea490](https://github.com/pmoscode/SerMon/commit/c1ea490a7562810ad9323d54eb5522d5dd7b4b71))


### Reverts

* **load-test:** no live streams in the report ([13a3b30](https://github.com/pmoscode/SerMon/commit/13a3b308b7fbbf005ae984eab9907ef98b2fa0b6))

## [1.0.0-rc.5](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.4...v1.0.0-rc.5) (2026-12-04)


### Bug Fixes

* **deps:** minimatch 11.0.10 ([396d843](https://github.com/pmoscode/SerMon/commit/396d8432c080764e515b9c5df2598284c2a70e43))
* **server:** a session beyond its budget leaves its address alone ([36dea9e](https://github.com/pmoscode/SerMon/commit/36dea9ed2911cbee8634391c4ba65498670fabfd))
* **server:** connection errors of a channel without their cause ([c9d3fe3](https://github.com/pmoscode/SerMon/commit/c9d3fe3d01b02e1285f552d3b95c06c2314c2161))
* **server:** e-mail channels take addresses at a domain only ([38b8193](https://github.com/pmoscode/SerMon/commit/38b8193b6e8280b8fe512f64c1d6d506ab36cbf8))
* **server:** no instance-wide numbers of security events in the API ([09beb49](https://github.com/pmoscode/SerMon/commit/09beb498878dcabd34929efdcb35bfe5d16201cd))

## [1.0.0-rc.4](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.3...v1.0.0-rc.4) (2026-12-04)


### Features

* **server:** report failing database jobs to the superadmins ([d6a8944](https://github.com/pmoscode/SerMon/commit/d6a8944d15683ca2b9d8f6f0d5bdb3a3cfab0827))


### Bug Fixes

* **deploy:** update the TimescaleDB extension after a new image ([4a2c8af](https://github.com/pmoscode/SerMon/commit/4a2c8afd20fe260562c38c584bb1df98afa3fe15))
* **scripts:** log in again when a session ends during a round ([0564719](https://github.com/pmoscode/SerMon/commit/056471944b9518507799916a42d844ab3b181696))

## [1.0.0-rc.3](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.2...v1.0.0-rc.3) (2026-12-04)


### Features

* **alerting:** keep network rate alerts calm below a minimum rate ([6a2b18f](https://github.com/pmoscode/SerMon/commit/6a2b18f51b7844c145e14d63df485e80f5a5652b))
* **liveview:** name the container of each process ([b3a1060](https://github.com/pmoscode/SerMon/commit/b3a10608c58092a4983a14bead6dd3775ffb467b))
* **modules:** let admins dismiss module suggestions per group ([bed59ae](https://github.com/pmoscode/SerMon/commit/bed59ae6587c547d23831ba3d2222e123721b4ed))
* move a node into another group ([f542e0b](https://github.com/pmoscode/SerMon/commit/f542e0b9986cbd57ce11f8ec298ebfd854dbadcc))
* **packaging:** remove the agent with install.sh --uninstall ([ca0be38](https://github.com/pmoscode/SerMon/commit/ca0be381ab28b5a5296536cecc4056506ac8df4d))
* **report:** add support for excluding time windows in load reports ([5a0c87d](https://github.com/pmoscode/SerMon/commit/5a0c87d62e1cf00a3fe8111e8134a55eed14f74d))
* **server:** limit the requests of every session and client of the web API ([b47cebc](https://github.com/pmoscode/SerMon/commit/b47cebca924de6bd3fbb3e5e2da7e1c6867fd8e8))
* **web:** explain each active alert by the help of its rule ([80bd72a](https://github.com/pmoscode/SerMon/commit/80bd72a2e55210f11e9f9835a3fc83f097e2fb61))
* **web:** from the overview down to the details ([9112622](https://github.com/pmoscode/SerMon/commit/9112622ce8d5adcb8ba99997c4e103e42681212d))


### Bug Fixes

* **agent:** continue after the server's sequence when the buffer went back ([41ca2a2](https://github.com/pmoscode/SerMon/commit/41ca2a2e5fb02e23cbff5c15c0dfa43cd5b0fcb7))
* **deploy:** let Caddy drop idle connections before the server does ([7477ca6](https://github.com/pmoscode/SerMon/commit/7477ca6e34f63bff786855733bf3669aba0e44f8))
* **helper:** a replaced helper ends so the new one answers ([07313a0](https://github.com/pmoscode/SerMon/commit/07313a0a88571e4c922e9156df86098bac54d62a))
* **helper:** bind the socket without changing the process's umask ([6737383](https://github.com/pmoscode/SerMon/commit/673738302033461b0a53991bb3898386fe9100e6))
* **logs:** a live tail stops at once when its client is gone ([68f8f8b](https://github.com/pmoscode/SerMon/commit/68f8f8b07b9e9668562a0f2c164baaff04543950))
* **modules:** take each container log line once, however many share a timestamp ([cce8e0f](https://github.com/pmoscode/SerMon/commit/cce8e0f9614e4cbba40fd7668802660f120e56c9))
* **release:** verify the published release with the workflow's token ([8262ed1](https://github.com/pmoscode/SerMon/commit/8262ed183e7a6dbb679153fcdf939a446f43193c))
* **scripts:** a refused login of the sampler waits before the next ([4768a29](https://github.com/pmoscode/SerMon/commit/4768a2900bb297e3776fb7fadaca2e5ee9eb5fd8))
* **scripts:** never extrapolate a part below its measured size ([13a4a8b](https://github.com/pmoscode/SerMon/commit/13a4a8bdef084567b067f77575d5ddcee59412a7))
* **scripts:** numbers with a decimal point under any locale ([15e83a3](https://github.com/pmoscode/SerMon/commit/15e83a351600fb42d44c4c3c53bfd9ce8240f8b3))
* **server:** plan the metric readers with the values of each call ([ae934bd](https://github.com/pmoscode/SerMon/commit/ae934bd5d0049410ebf65d310059c932abf69873))
* **web:** load the security source notice only for a node that needs it ([da083bc](https://github.com/pmoscode/SerMon/commit/da083bcb4adcfa3eb0df8d445df6307dbd08584d))
* **web:** say when an invitation mail could not be sent ([c51748f](https://github.com/pmoscode/SerMon/commit/c51748f6422af8ba451afe9aedf3d9a4effbda6c))

## [1.0.0-rc.2](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.1...v1.0.0-rc.2) (2026-11-27)


### Features

* **deploy:** PostgreSQL write settings, Loki and log histogram measured ([2d4d42f](https://github.com/pmoscode/SerMon/commit/2d4d42fc6ac2f325a7ec220788521b335242eb31))
* **server:** compress the metric aggregates ([4e5bb5e](https://github.com/pmoscode/SerMon/commit/4e5bb5eb73a8aafa203e5096cff8691145c6a9c6))
* **server:** instance default for the retention of security events ([f9d9d5a](https://github.com/pmoscode/SerMon/commit/f9d9d5aad07b804b1f6161e60caa40ec32c4c4c5))
* **server:** log histogram over long ranges from counts of the ingest ([d0e0609](https://github.com/pmoscode/SerMon/commit/d0e060987f806f12109be46bf105fc56ca3df4f5))


### Bug Fixes

* **server:** an empty setting counts as unset ([7ad8aab](https://github.com/pmoscode/SerMon/commit/7ad8aaba8fd17ef352e0d77ff0629fa6112e1446))
* **web:** the log histogram puts aligned points into the right bucket ([ccb9088](https://github.com/pmoscode/SerMon/commit/ccb908804ba7b80ccae611b7e39686f8800e112f))

## [1.0.0-rc.1](https://github.com/pmoscode/SerMon/compare/v1.0.0-rc.0...v1.0.0-rc.1) (2026-11-27)


### Features

* add log entries to the agent protocol and normalize journal and file lines ([aabbf3e](https://github.com/pmoscode/SerMon/commit/aabbf3e71a88388791277e917cdfc0da7e35f8ca))
* add the agent installer, signed downloads and a hardened unit ([fc36f00](https://github.com/pmoscode/SerMon/commit/fc36f005acb2adc1b47f4ab1b83725ec03a7d83f))
* add the alert page with history and acknowledging ([11825e8](https://github.com/pmoscode/SerMon/commit/11825e8b7095af8299c7e3fae3df5c2a62b5ab64))
* add the organization admin, the add-node wizard and invitations ([65130b1](https://github.com/pmoscode/SerMon/commit/65130b1488e237bdc17a2dc8e88e0d2296b45062))
* add the rule editor with YAML import, diff and export ([11847f3](https://github.com/pmoscode/SerMon/commit/11847f378d7dfff18fede4d788255fc9f2c051dc))
* **agent:** add a simulator for virtual nodes ([dab68f1](https://github.com/pmoscode/SerMon/commit/dab68f1670e6f97c48052af16dada70fe76f7e59))
* **agent:** add agent skeleton with CLI, config and core ports ([932d79e](https://github.com/pmoscode/SerMon/commit/932d79e69ce6100ef3c671a45c8d29376e253320))
* **agent:** add enrollment with pinned TLS and stored identity ([ca299f3](https://github.com/pmoscode/SerMon/commit/ca299f3e886ac3c9cd69974c17f4a9964a23d7d7))
* **agent:** add metric collectors and the collection scheduler ([a2c8825](https://github.com/pmoscode/SerMon/commit/a2c88255b457c4ff20db3729f15bcde03ed8d77a))
* **agent:** add the journald source ([f473415](https://github.com/pmoscode/SerMon/commit/f473415f32be48e76d2e7566c9dad49c500f31ce))
* **agent:** add the security event parsers ([6713169](https://github.com/pmoscode/SerMon/commit/6713169501ce083fd0f8e650431c3a82f66ecf7b))
* **agent:** add transport with buffered batches, throttling and rotation ([ee4fbb7](https://github.com/pmoscode/SerMon/commit/ee4fbb7d894d03d517c3486aaecf2cc0e13946ff))
* **agent:** add write-ahead log buffering data until the server acks it ([6468bab](https://github.com/pmoscode/SerMon/commit/6468baba30b1b4788b7228d3fd8f488c96cfff70))
* **agent:** containers of Docker and Podman from cgroup v2 ([4140bcc](https://github.com/pmoscode/SerMon/commit/4140bcc8cd2ae81674e63bb04a48779fbd85a8c3))
* **agent:** discover the services a module fits ([cdf8ed6](https://github.com/pmoscode/SerMon/commit/cdf8ed6b30bb3ff8d11bfe7ad520014394b42801))
* **agent:** Docker over the socket, read only and allowed by the host ([1db1f7d](https://github.com/pmoscode/SerMon/commit/1db1f7dd66e85ab0855e745f7378c44d1cf8b105))
* **agent:** follow the log files of the groups' globs with multi-line entries ([d2a0639](https://github.com/pmoscode/SerMon/commit/d2a06392295c840eb290ed12ecce422c38c59dd2))
* **agent:** HTTP and TCP checks on the modules' HTTP client ([8f75296](https://github.com/pmoscode/SerMon/commit/8f75296b20548253f432ebc80e0997000f9178b1))
* **agent:** let the root helper run the package managers and reboots ([e056461](https://github.com/pmoscode/SerMon/commit/e0564616e7c3662fad652c880282278a0c451f25))
* **agent:** let the root helper take requests only from the agent ([b4788fa](https://github.com/pmoscode/SerMon/commit/b4788fafb73264b05083f0f8ec0b775c5bfdf0bd))
* **agent:** MySQL and MariaDB module with its own small client ([a0780d2](https://github.com/pmoscode/SerMon/commit/a0780d2c7cd1336b45d6a509469f6ba40d399371))
* **agent:** parse what apt, dnf and apk list as available updates ([a14c84b](https://github.com/pmoscode/SerMon/commit/a14c84bb3257f284d48fb56db3f832be2e929566))
* **agent:** play alert scenarios in the simulator ([66734e0](https://github.com/pmoscode/SerMon/commit/66734e06c593fd99d4e896d217ae95f2fd62e8c2))
* **agent:** PostgreSQL module with its own small client ([6ea3f54](https://github.com/pmoscode/SerMon/commit/6ea3f5457ca80edaab14b3a3faea2394039a3157))
* **agent:** redact secrets with built-in patterns and rules of the organization ([d60447f](https://github.com/pmoscode/SerMon/commit/d60447f5dc390b2705dbdd4a7140037ced8fa719))
* **agent:** report RAID, time synchronisation and failed systemd units ([da6f352](https://github.com/pmoscode/SerMon/commit/da6f35258df930a70ecaefc431ea9199d23deb8a))
* **agent:** report the host's updates through the root helper ([75230b0](https://github.com/pmoscode/SerMon/commit/75230b04424f76c5713f7255547f2c5a43ff9da1))
* **agent:** run integration modules with isolation and local veto ([709d3d0](https://github.com/pmoscode/SerMon/commit/709d3d0d8c65e06b5a53ae61bb2d3abc4eeac3e8))
* **agent:** run the server's update and reboot commands through the helper ([43eae6e](https://github.com/pmoscode/SerMon/commit/43eae6e31e1cbac354190724fc509a05544b1dc5))
* **agent:** ship log entries from the journal and log files through the buffer ([a79fde5](https://github.com/pmoscode/SerMon/commit/a79fde55e351027bb0db88f6bffe7533a2a0ee2f))
* **agent:** state and restarts of selected systemd units ([63851c7](https://github.com/pmoscode/SerMon/commit/63851c7290f64619b5549f7b1260dea5058c03bd))
* **agent:** take process snapshots for the live view on the server's request ([8393117](https://github.com/pmoscode/SerMon/commit/83931179ba0f7bf4dbb704fb02bf2e660362467d))
* **agent:** the Apache module reads server-status?auto ([96db6e8](https://github.com/pmoscode/SerMon/commit/96db6e84a4f18503e924f9e8615902d6d77d191f))
* **agent:** the nginx module reads stub_status ([f81e3d8](https://github.com/pmoscode/SerMon/commit/f81e3d8b48ef71cc3da18800f2a01df2b6f57981))
* **agent:** the Prometheus scraper maps /metrics onto the catalog ([44a76ff](https://github.com/pmoscode/SerMon/commit/44a76ff1edaf5459ff27409f0a66f1974e970ffb))
* **agent:** the Redis module reads INFO ([c71911e](https://github.com/pmoscode/SerMon/commit/c71911e1cea1cc0767396bc72b1a2ab20a665652))
* **agent:** the TLS module watches certificates of files and endpoints ([73f6ff1](https://github.com/pmoscode/SerMon/commit/73f6ff12f7ffce8cf06054c5831f1a25f7439e72))
* **agent:** up metrics and down rules for PostgreSQL and MySQL ([d3f5af0](https://github.com/pmoscode/SerMon/commit/d3f5af05fed8d11c2ffb62e45af88aad58aedd39))
* alert on server security events and monitor the server itself ([b28cb12](https://github.com/pmoscode/SerMon/commit/b28cb12285ae0ffeea15b8fc74dc8472527494e5))
* **alerting:** container, Docker and certificate rules of the modules ([385abf3](https://github.com/pmoscode/SerMon/commit/385abf35f1ffe4b76037367e503ba7d9b7690323))
* **alerting:** default rules of the modules and a module selector ([0b8bc62](https://github.com/pmoscode/SerMon/commit/0b8bc62aa71fc8fd7be160d9c3b2381ac5560b69))
* build signed agent packages and run the E2E demo on arm64 nightly ([46ebaa7](https://github.com/pmoscode/SerMon/commit/46ebaa70a88fb47e6daba818a7723234a4f6f33a))
* cancel rollouts and runs, pause an organization's updates ([167cc9f](https://github.com/pmoscode/SerMon/commit/167cc9fe9f89fa7ff002d9429a1005f4164a2ae6))
* capacity dashboard with fill forecasts and 30-day trends ([1ab1a2c](https://github.com/pmoscode/SerMon/commit/1ab1a2c466e34578ed588cd3daee30a36f99fecf))
* commands carry the time the agent may start them ([846ab91](https://github.com/pmoscode/SerMon/commit/846ab911753088c784e5caf2cec9ecaeb3e6e94b))
* container logs through the Docker module into the log pipeline ([bf8f898](https://github.com/pmoscode/SerMon/commit/bf8f8989056e86c49aa96475bc3787743fe28685))
* credentials of the modules end to end ([c605516](https://github.com/pmoscode/SerMon/commit/c60551632b812f8d24961e1c96c9af2bdd3b24e2))
* deactivate and delete nodes ([e0536d3](https://github.com/pmoscode/SerMon/commit/e0536d32fb664a7e934211b225d3d641f9b9ca95))
* delete an organization's logs in Loki before its data ([f91e076](https://github.com/pmoscode/SerMon/commit/f91e0765e905aaa2d6cff0e8983f0f156aa945ca))
* delete and export personal data of accounts ([911d2ce](https://github.com/pmoscode/SerMon/commit/911d2ce21e2256673e3e95d7a978cbf5c66fe4f9))
* **deploy:** add a hardened production compose and run the E2E demo against it ([f37facf](https://github.com/pmoscode/SerMon/commit/f37facfbd68d5780fa2a429310ef9dbc6e48d05f))
* **deploy:** add Loki to the production compose and a client for it ([f8ee8de](https://github.com/pmoscode/SerMon/commit/f8ee8de73bf7c220fcb71e143f812f41f0f23ca9))
* **deploy:** bound Loki's memory in the production compose ([107e3c5](https://github.com/pmoscode/SerMon/commit/107e3c5d6acb0a7191d15310740cc63550da6125))
* **deploy:** migrate as an owner without superuser in a one-shot service ([afb0c1d](https://github.com/pmoscode/SerMon/commit/afb0c1d275ea1fab8532b2d4e0ba864d7da14c52))
* **deploy:** production compose on the published server image, pinned by digest ([7da5d20](https://github.com/pmoscode/SerMon/commit/7da5d206f9cdb54b47fb6d8dfd2ba935aceeae05))
* **dev:** add development environment with hot reload and devcontainer ([101145b](https://github.com/pmoscode/SerMon/commit/101145bde5f29622bde5081f9986bc121ca4c0c3))
* explore logs with filters in the URL, a histogram, context and live tail ([6603467](https://github.com/pmoscode/SerMon/commit/6603467b9e4464c6818598fcb7f0700f0b74dfdc))
* fleet heatmap of nodes over time ([233fffa](https://github.com/pmoscode/SerMon/commit/233fffa1f3d3e04a3addea750ca98b737054e3d6))
* **helper:** read SMART through the root helper ([8061019](https://github.com/pmoscode/SerMon/commit/8061019ff898967160e62d74c608527c4e443dd0))
* implement end-to-end demo environment with systemd agents and Playwright tests ([e5f1d08](https://github.com/pmoscode/SerMon/commit/e5f1d08c7bf6bb68a717bc0794604dd3fa6eb4c7))
* **ingest:** keep room for rare security events in a flood ([160ff42](https://github.com/pmoscode/SerMon/commit/160ff428e83ea7740aa89597543314267a543735))
* keep organizations from delaying each other's alerts ([9f3cde8](https://github.com/pmoscode/SerMon/commit/9f3cde864b73509540ed8445e1262c9fab9e7481))
* lock and delete organizations ([6572938](https://github.com/pmoscode/SerMon/commit/65729389a90e55cf804aeb356f600c82c3183406))
* manage node identities in the UI and keep the header on one line ([b0cb360](https://github.com/pmoscode/SerMon/commit/b0cb360b32212a727f455cbc5d4304be1c5fa800))
* manage organizations with quotas in the UI ([88b02f6](https://github.com/pmoscode/SerMon/commit/88b02f656cd6eff03ea6cb970c6d94ccee557421))
* manage the log settings in the admin area with a viewer switch and a rule test ([ee112b5](https://github.com/pmoscode/SerMon/commit/ee112b544ed4d6a50f13f0350419534b37ccc7e9))
* **packaging:** rotate the repository keys through the agent package ([77a1039](https://github.com/pmoscode/SerMon/commit/77a10392be2cdb3864ff870b66806f54814212af))
* **packaging:** ship the root helper as a package and with install.sh ([dedecb0](https://github.com/pmoscode/SerMon/commit/dedecb087fd418600406046d905d909ea999a1ff))
* **proto:** add protocol schema with validation and code generation for Rust, Go and TypeScript ([5e834b9](https://github.com/pmoscode/SerMon/commit/5e834b9b04ba7ffef8c11e79437851c5a2e4ae35))
* **proto:** messages of the modules ([cf2381f](https://github.com/pmoscode/SerMon/commit/cf2381fdbfe3e6c670582ad736198baa7a2b5dda))
* **proto:** update reports, command results and helper commands ([bd7b545](https://github.com/pmoscode/SerMon/commit/bd7b545252e2635a7666be55efd7de158544ddd8))
* query logs with typed filters, a histogram and the context of an entry ([53ea0ee](https://github.com/pmoscode/SerMon/commit/53ea0ee74065ebd5604b8bf168e1b25dd00f89dc))
* read security events from log files on hosts without journald ([60fee7a](https://github.com/pmoscode/SerMon/commit/60fee7ad192c71a9b4b3cff8a172f2b6628907e7))
* renew the step-up with the password ([e6c44be](https://github.com/pmoscode/SerMon/commit/e6c44be2023f89fa6ce70483e5cec1de190ecbe2))
* report reboots and the security source on hosts without journald ([ef5543b](https://github.com/pmoscode/SerMon/commit/ef5543bf131df8f4ed7caad1707918b8bbc5baa9))
* retention of logs and security events per organization ([a064815](https://github.com/pmoscode/SerMon/commit/a064815495e7aae849d9c307bd257afec8c70409))
* roll the agent CA over in the UI and warn before it expires ([3148dfa](https://github.com/pmoscode/SerMon/commit/3148dfa7c709b86f04b6d24ac992b016bc554539))
* send invitations only by mail in production, add the operating mode ([078730a](https://github.com/pmoscode/SerMon/commit/078730a21e8daa03647de10da352e7c8fa6e8c94))
* send log settings and redaction rules from the server to the agents ([5185db7](https://github.com/pmoscode/SerMon/commit/5185db73b827570e3774996bc62b6558c0e3a63c))
* **server:** add access management API for groups, members and roles ([51328e0](https://github.com/pmoscode/SerMon/commit/51328e03e6d6a2ca1de3bb55024a209dd8667b36))
* **server:** add agent CA rollover with trust bundle ([c73cb8a](https://github.com/pmoscode/SerMon/commit/c73cb8a0d48c88e3c4c49d089da0957cb048b098))
* **server:** add agent enrollment endpoint ([c406abe](https://github.com/pmoscode/SerMon/commit/c406abe2543e46abea284cda9f78870e50c24f73))
* **server:** add an instance-wide audit log for CA actions ([a31c1c6](https://github.com/pmoscode/SerMon/commit/a31c1c60031c0ae92ce8430cf3c51c79e2a7c855))
* **server:** add auth persistence and tenant-less checks via sermon_definer ([f1265a7](https://github.com/pmoscode/SerMon/commit/f1265a788380b76798142ac359cb806454b7ba1f))
* **server:** add auth web API with session cookie and CSRF protection ([609bf9f](https://github.com/pmoscode/SerMon/commit/609bf9f3a8a7ccbe623f27a71a8e5a3249e5e559))
* **server:** add certificate rotation and parallel-use protection ([3e786fe](https://github.com/pmoscode/SerMon/commit/3e786fe381564c096f3cec40fff642afbf625b5a))
* **server:** add database foundation with tenant scope and row-level security ([ec09cac](https://github.com/pmoscode/SerMon/commit/ec09cac75b2825e06bc0d1c9ce2822e7eee26c88))
* **server:** add domain types and central authorization policy ([048f973](https://github.com/pmoscode/SerMon/commit/048f973eafc808d071d7056c5b30e60a323608ea))
* **server:** add enrollment tokens for new agents ([d76503b](https://github.com/pmoscode/SerMon/commit/d76503b8d0e3124300ad041d4d21f4409c654e78))
* **server:** add first installation with init command and setup token ([1c04895](https://github.com/pmoscode/SerMon/commit/1c04895f9093500c2a768df162e363f714bf3629))
* **server:** add Go server skeleton with health endpoints and graceful shutdown ([71c4a3a](https://github.com/pmoscode/SerMon/commit/71c4a3ae1d47617e57bd25041c58d0e639afbfff))
* **server:** add internal agent certificate authority ([996706f](https://github.com/pmoscode/SerMon/commit/996706f8f032f1e4fcc4d8bb9d68233eb5bda8d4))
* **server:** add login use case with lockout and rate limiting ([ccb982a](https://github.com/pmoscode/SerMon/commit/ccb982a87a5db2fb1a33a6cde5695019b31afac2))
* **server:** add member invitations by single-use link ([88afbdd](https://github.com/pmoscode/SerMon/commit/88afbddd92147b0415ae8caebb8d7096334dc55f))
* **server:** add metric catalog and drop unknown metrics at ingest ([d112804](https://github.com/pmoscode/SerMon/commit/d112804fbd44c6ad0f34043e080d34d46c9e1af4))
* **server:** add metric store on TimescaleDB with tenant-safe reads ([228d07d](https://github.com/pmoscode/SerMon/commit/228d07d8076da49846599836e0f00d308a78cd6a))
* **server:** add metric, fleet and node read APIs for the web UI ([3dbf48b](https://github.com/pmoscode/SerMon/commit/3dbf48be81755d67bed7e191930e7a0e9d9fc059))
* **server:** add mTLS agent API with session handling ([ac9f969](https://github.com/pmoscode/SerMon/commit/ac9f969cb96ce6b8f4ff96e6b8c877b578ec4fcb))
* **server:** add node groups, role bindings, audit log and session authentication ([fa7cc8c](https://github.com/pmoscode/SerMon/commit/fa7cc8c8b0c759a17fdbab43648edd6392b1e9f8))
* **server:** add on-demand key rotation for nodes ([4f39727](https://github.com/pmoscode/SerMon/commit/4f39727a251dcf767dccbbefbbf2b8ae0ffd7606))
* **server:** add organization management for the superadmin ([3d9bd1c](https://github.com/pmoscode/SerMon/commit/3d9bd1cba267683308958d3ea5927f03ef6fd619))
* **server:** add password hashing and password policy ([ac0e1f1](https://github.com/pmoscode/SerMon/commit/ac0e1f16730e1055ac055549ade40832c1eb48c7))
* **server:** add ring buffer for 1 s values and query routing ([5556ed9](https://github.com/pmoscode/SerMon/commit/5556ed95e4ee9fb71e9f7adf90f896e50e81e64e))
* **server:** add safehttp, the SSRF-safe client for outgoing requests ([2d08298](https://github.com/pmoscode/SerMon/commit/2d082983f35f7b1fce31c9ca915fdbb58ac5a31c))
* **server:** add secrets box for encryption at rest ([0cb64ed](https://github.com/pmoscode/SerMon/commit/0cb64ed8a15e30b9815665bf268da130a28df53d))
* **server:** add server-side session management ([53d0de2](https://github.com/pmoscode/SerMon/commit/53d0de2cd3cc4fa97b16069c5da31864b0dba8cb))
* **server:** add the alert domain with thresholds and the state machine ([70ddad9](https://github.com/pmoscode/SerMon/commit/70ddad91bf83e5a7b64e53111fc0638ada8af1b3))
* **server:** add the alert rule schema, loader and default rules ([9f9163c](https://github.com/pmoscode/SerMon/commit/9f9163c98195fb95a070d18b7af6b3131c00811a))
* **server:** add the e-mail, webhook and ntfy channels ([afd3fe9](https://github.com/pmoscode/SerMon/commit/afd3fe9fb9c3af06017c8f5f370c02be855f7a93))
* **server:** add the event rule type and the security default rules ([4e982bd](https://github.com/pmoscode/SerMon/commit/4e982bd8b59ab3c8f2b08bc3e7ac4480455765a2))
* **server:** add the notifier framework with channels and a delivery queue ([7427ca4](https://github.com/pmoscode/SerMon/commit/7427ca4dc53bfae2c7cae063cd4e99d865642f16))
* **server:** add the rule types threshold, rate, absence, state and prediction ([08afa39](https://github.com/pmoscode/SerMon/commit/08afa394c9f9644b62749af03e78182d984eb1d1))
* **server:** add the Slack, Teams, Discord and Mattermost channels ([7a123ca](https://github.com/pmoscode/SerMon/commit/7a123ca112d3c14018f49b637f44bab0b1bd32ca))
* **server:** add the Telegram, Gotify and Pushover channels ([1718837](https://github.com/pmoscode/SerMon/commit/171883743de723517482b146121620b782b2ee6f))
* **server:** add TOTP two-factor authentication with recovery codes ([be311c7](https://github.com/pmoscode/SerMon/commit/be311c76cbc45f45c79b59f6f1cababa1b4c4f71))
* **server:** anomaly detectors with golden tests and a benchmark ([48d73d2](https://github.com/pmoscode/SerMon/commit/48d73d211de506fe17e9c41a8699ec485e6aa987))
* **server:** anomaly rule type and the default rule ([d209bfc](https://github.com/pmoscode/SerMon/commit/d209bfc3bdc11e5f41671224c12cbd9afb8b9280))
* **server:** anomaly worker and the readers of its results ([3699966](https://github.com/pmoscode/SerMon/commit/36999661677a8c05ac1dc6d9f71b3be5ed27c908))
* **server:** default rules for pending updates and reboots ([9179997](https://github.com/pmoscode/SerMon/commit/91799975c4509274dc1e4a09711e1cff4de1fee4))
* **server:** deliver commands to the agents across instances ([60de882](https://github.com/pmoscode/SerMon/commit/60de8824e71c143ead1cca92b621a178e033f7a3))
* **server:** encrypted backup and restore of an instance ([c570748](https://github.com/pmoscode/SerMon/commit/c57074874b36acc3d953e534f121fa2feb1e80c4))
* **server:** evaluate security events, learn login sources and export them as CSV ([c8f33d1](https://github.com/pmoscode/SerMon/commit/c8f33d1751c3ef3506367a1125fd19cc07734cdb))
* **server:** ingest agent batches into the metric store ([34e1680](https://github.com/pmoscode/SerMon/commit/34e16800eb0eac1bb138915ed6350b5b87b2dad1))
* **server:** keep an update policy per node group ([5ff99b2](https://github.com/pmoscode/SerMon/commit/5ff99b22e8de5f1a3099dbe3648925304d342b81))
* **server:** limit live streams and re-check their session ([97202d9](https://github.com/pmoscode/SerMon/commit/97202d98531eaaeab82181268b6dcff523f72d71))
* **server:** map OIDC groups to roles and provision accounts just in time ([32ce6a8](https://github.com/pmoscode/SerMon/commit/32ce6a80a99d278b097f022f077333a860806a0d))
* **server:** modules per node group with schema check, delivery and reports ([fca7642](https://github.com/pmoscode/SerMon/commit/fca7642ff49ca11e1bbddd961c64eda1f45a8101))
* **server:** mute alert notifications with silences and maintenance windows ([92f494d](https://github.com/pmoscode/SerMon/commit/92f494d966dcd88d2e412138189121a3c10e8426))
* **server:** passkeys as sign-in, second factor and step-up ([405e3d4](https://github.com/pmoscode/SerMon/commit/405e3d456a0a25cfe9ba6ecd407ddd8ab7807457))
* **server:** read the run history, rollouts and update badges ([966aa20](https://github.com/pmoscode/SerMon/commit/966aa203c5c95512133dea38056f77ad172b93e5))
* **server:** read-only kiosk tokens for shared dashboards ([b5b991c](https://github.com/pmoscode/SerMon/commit/b5b991c8443d31dfa08f65da64e973f92b5ce6dc))
* **server:** relay the live process view from the agents to the browsers ([367d53b](https://github.com/pmoscode/SerMon/commit/367d53bb876eee6be5202a6c419e835a3ceceb18))
* **server:** roll the update policies out with an orchestrator ([b27c01a](https://github.com/pmoscode/SerMon/commit/b27c01aef66a2fe7785046c5a5b0b99e45de7480))
* **server:** route alerts to channels with notification policies ([a5ea5a1](https://github.com/pmoscode/SerMon/commit/a5ea5a156a546d6921b775a92d81a63247c3e8b0))
* **server:** run the alert engine with leases and persistent state ([3e31ee9](https://github.com/pmoscode/SerMon/commit/3e31ee9d053bf710b53959e60408b7a25c5d6adf))
* **server:** serve own metrics on a separate listener ([50e0aa5](https://github.com/pmoscode/SerMon/commit/50e0aa56a6ae2032199e4d5e396d8880607cc674))
* **server:** sign in over an OpenID Connect provider ([e163de0](https://github.com/pmoscode/SerMon/commit/e163de00e3d0ac6e041ec70d74c0ca64ebd0325b))
* **server:** store custom dashboards with sharing and JSON import ([4666a25](https://github.com/pmoscode/SerMon/commit/4666a257343d572054cfe9cee3f571fef01311e7))
* **server:** store the nodes' update reports and show them ([8c4dfc0](https://github.com/pmoscode/SerMon/commit/8c4dfc0ee66f70b2839f462098090fc024997a79))
* show alert statistics and lead from an alert into the node's charts ([46cb182](https://github.com/pmoscode/SerMon/commit/46cb182ce09961232488e264196037e5f2321990))
* show the countries of addresses from a local GeoIP database ([703350e](https://github.com/pmoscode/SerMon/commit/703350e9deaa206c2faa62da11e1ca4738fd08db))
* sign in over OIDC in the UI and test it against Dex ([fd902da](https://github.com/pmoscode/SerMon/commit/fd902dab3f2bb838605c232864452be360f2c721))
* signed package repositories served by the server ([1647073](https://github.com/pmoscode/SerMon/commit/16470735d51f43ab73a1503fda8d993a33593bf1))
* store and query security events ([ec43808](https://github.com/pmoscode/SerMon/commit/ec438083aba07c42f4dcf49b2f2937a1311c632b))
* store the agents' log entries in Loki ([371dda9](https://github.com/pmoscode/SerMon/commit/371dda9d0bc003fc0a90c93570629743375077fc))
* tag nodes and match the tags in rules, policies and silences ([013cc30](https://github.com/pmoscode/SerMon/commit/013cc30da14059e5890f2a5df69d2db6aa8af128))
* tail logs live by polling a sliding window of Loki ([eb75104](https://github.com/pmoscode/SerMon/commit/eb7510415ba5018cbe8941158f568a3572d0e004))
* the root helper updates itself with the agent ([f5a858e](https://github.com/pmoscode/SerMon/commit/f5a858ee5bff8ea83a93f22fb2dd9b551e0e4368))
* update agents from the server, by hand or by policy ([dd971be](https://github.com/pmoscode/SerMon/commit/dd971bec0ab86544c7690dafa95653e92f988eef))
* update and reboot nodes by hand ([606ec2b](https://github.com/pmoscode/SerMon/commit/606ec2b678abf25a6b4dcdf89e2abd37dd2a0f0a))
* update the agent itself through the root helper ([5ebed4f](https://github.com/pmoscode/SerMon/commit/5ebed4f14beee1387bf36a9c54b6d014b978ddd3))
* **web:** add app shell, login and setup pages ([61d50c8](https://github.com/pmoscode/SerMon/commit/61d50c81afe8014f4710725456daa8b2a0c74b75))
* **web:** add chart basis, value formatting and help pipeline ([b3b1c40](https://github.com/pmoscode/SerMon/commit/b3b1c40cda0d322d2cb2081cd5a1d52910bb632b))
* **web:** add SvelteKit SPA embedded into the server with strict CSP ([50bb08c](https://github.com/pmoscode/SerMon/commit/50bb08c8af44a196b97d11c4779c998448f489ff))
* **web:** add the fleet overview ([5933d7d](https://github.com/pmoscode/SerMon/commit/5933d7d6b180cf611c7a2abda32899513b3ed888))
* **web:** add the node detail page ([80d4a8e](https://github.com/pmoscode/SerMon/commit/80d4a8e0dc9c80fba6333c9787d56ddd6049fca8))
* **web:** add the second factor to login, step-up and a security page ([495cdd0](https://github.com/pmoscode/SerMon/commit/495cdd0109bd304ed69e70b404f39631ccae93c7))
* **web:** add the security dashboard and a security tab on the node page ([00230c1](https://github.com/pmoscode/SerMon/commit/00230c12bae6df196a32b07d1983e599306a5659))
* **web:** an updates dashboard, the run history and the policy editor ([2b24a42](https://github.com/pmoscode/SerMon/commit/2b24a42c03dfb9c6ef5f6ac1435bf59d4e725563))
* **web:** anomaly band, what was unusual and the anomalies dashboard ([47a20e9](https://github.com/pmoscode/SerMon/commit/47a20e9648ac1912eb36d36fa77d340435653fed))
* **web:** compare two to four nodes side by side or overlaid ([4ae794a](https://github.com/pmoscode/SerMon/commit/4ae794a1d287b0a149d29168019dc6081c0810f0))
* **web:** edit custom dashboards on a keyboard-friendly grid ([82ce1d6](https://github.com/pmoscode/SerMon/commit/82ce1d69cff77566a4dfac374b4c023d6f0bc8ec))
* **web:** kiosk displays with rotation and stale data hints ([fe55a12](https://github.com/pmoscode/SerMon/commit/fe55a125464cd50f934a360cbb4bb54562810e8e))
* **web:** manage channels, policies, maintenance windows and silences ([0c3fdc0](https://github.com/pmoscode/SerMon/commit/0c3fdc00b5feaebb629702a007a14cf8f5a36090))
* **web:** module forms from the schema, node tab and suggestions ([8f403e9](https://github.com/pmoscode/SerMon/commit/8f403e9ac2493cc889ab0be737e18ba04cdaa2d1))
* **web:** passkeys in the account security, at sign-in and for the step-up ([8c56558](https://github.com/pmoscode/SerMon/commit/8c56558a2e9adc180cd7ea38014621273acc663b))
* **web:** show a node's processes live like top ([cd09945](https://github.com/pmoscode/SerMon/commit/cd09945010cd45d866c740468ac5f90d3fe2a1ee))
* **web:** widgets and variables of custom dashboards ([58ab85d](https://github.com/pmoscode/SerMon/commit/58ab85dd8d09f9fd54b8dfdc4ab9fa24b3f2247e))


### Bug Fixes

* **agent:** a cut message keeps no half token for the redaction ([0e3b891](https://github.com/pmoscode/SerMon/commit/0e3b891ab32cbc3efc7b92ef4b0570e82f0d22c2))
* **agent:** allocate with jemalloc in the static builds ([9b03dd5](https://github.com/pmoscode/SerMon/commit/9b03dd56a4410ecb00a14816535ef7136017c4b4))
* **agent:** bound module names, ports and paths in the host's veto ([678c9e0](https://github.com/pmoscode/SerMon/commit/678c9e0728a30ecd4aca27efacd861cfd908f9ba))
* **agent:** check credential values against the module schema ([0f72292](https://github.com/pmoscode/SerMon/commit/0f7229288b71ee4aa3c3d68508f976bb8621895f))
* **agent:** container logs get their own share and lose no lines silently ([f8e1ad9](https://github.com/pmoscode/SerMon/commit/f8e1ad9341c815042f2edd7f0199a3cf0d09e727))
* **agent:** container rates on the agent's monotonic clock ([1c5a0e6](https://github.com/pmoscode/SerMon/commit/1c5a0e6af841221b917c745fa3bd3aeb1cd25962))
* **agent:** database logins can't be skipped or downgraded ([d437e62](https://github.com/pmoscode/SerMon/commit/d437e62f43e21333888a31b47b5f22430c63b15e))
* **agent:** harden plain HTTP, server texts, stored times and the simulator ([e2da06a](https://github.com/pmoscode/SerMon/commit/e2da06ab906b0351cb9507ab00d706a640c105ca))
* **agent:** keep the runner within clippy's line limit ([a89d7bf](https://github.com/pmoscode/SerMon/commit/a89d7bf201085b9fcd2d119de0d64828f78981d5))
* **agent:** never write the identity as root into the agent's directory ([0ae2ff9](https://github.com/pmoscode/SerMon/commit/0ae2ff98547f522b2f457a947be836ba1ead03c3))
* **agent:** SMART ratios in ppm ([def62f4](https://github.com/pmoscode/SerMon/commit/def62f43b8d6481d5f4593cd435775b14764749c))
* **agent:** take NOT_FOUND on the release stream as no helper ([44ac628](https://github.com/pmoscode/SerMon/commit/44ac62847fb2087faa439b8afb3aa2d76480b85b))
* **agent:** the modules reach the root helper only for ReadSmart ([599eaa0](https://github.com/pmoscode/SerMon/commit/599eaa0436431c83b28bf03319f3d096c376cc44))
* **agent:** the Prometheus scraper keeps a stable set of series ([5cc70cb](https://github.com/pmoscode/SerMon/commit/5cc70cb77cc6e1c649d09c69822da271577fef9e))
* **alerting:** show the CPU's use in its alert, not its idle time ([007d970](https://github.com/pmoscode/SerMon/commit/007d9702cf56adbabb53e0e0070fbceb63a3f53b))
* bind agent signatures to file and version, check the script without a public CA ([f114906](https://github.com/pmoscode/SerMon/commit/f1149060109737b2fb5c8371421c635378c994c9))
* close the findings of the M2 security review ([da04b11](https://github.com/pmoscode/SerMon/commit/da04b11791b541a1485095bc09d4fbc91457c7e9))
* close the remaining findings of the M2 security review ([a3134bf](https://github.com/pmoscode/SerMon/commit/a3134bf4d73c29ca235b5194c5993cfceac70da7))
* **deploy:** check PostgreSQL over TCP before dependent services start ([2176172](https://github.com/pmoscode/SerMon/commit/2176172c9ff09db9098c75e0e4fdba3978430057))
* **e2e:** let sudo work in RHEL hosts on Ubuntu 24.04 runners ([995664b](https://github.com/pmoscode/SerMon/commit/995664bed703f0658ff5c29dc2b2b14f64a664c7))
* findings of the M3 security review ([920c8d7](https://github.com/pmoscode/SerMon/commit/920c8d720b68d4c65eb860b96388082367070e73))
* findings of the M4 security review ([72f99b4](https://github.com/pmoscode/SerMon/commit/72f99b40bb42cb4329a23da00e7a0e0640d01a09))
* **fuzz:** build the fuzz targets without the agent's LTO release profile ([850be9a](https://github.com/pmoscode/SerMon/commit/850be9a499b21577a4bfe902702e72b347b1e4e7))
* invisible characters in label values become visible ([9274998](https://github.com/pmoscode/SerMon/commit/92749987a2ff48a7b9b69d2811e983480b813468))
* **metrics:** change series ID type to bigint and implement seen_at tracking for active series ([a230cc3](https://github.com/pmoscode/SerMon/commit/a230cc37a0e7195c4ce4c62c6811955170f6e792))
* **modules:** close the open hints of the M5 review ([e05ccab](https://github.com/pmoscode/SerMon/commit/e05ccab641a32f37bd478e6ea93186c7e6faf924))
* **modules:** metric catalogs of the SMART, HTTP and TCP modules ([0ce0d65](https://github.com/pmoscode/SerMon/commit/0ce0d659d06cbb3ca9f371b575f0c6acb5378f59))
* **packaging:** never send the token to another server, check the sermon user ([06b2729](https://github.com/pmoscode/SerMon/commit/06b27293e886a09b92a1eeb9c62cab2b63cc1f8a))
* **packaging:** send the agent's output to syslog under OpenRC ([17ca19b](https://github.com/pmoscode/SerMon/commit/17ca19b21aa26006de7e981ab8d80f9de3c8f626))
* remaining findings of the M3 security review ([6749586](https://github.com/pmoscode/SerMon/commit/674958609c1500285dcf2cb5f88f60031835b8fd))
* **repos:** take the apk architecture by its suffix ([b278f10](https://github.com/pmoscode/SerMon/commit/b278f106521e7f56b97d2b8a4e7778b54c40cd73))
* rollouts end cleanly when stopped, shortened or done ([af9b14e](https://github.com/pmoscode/SerMon/commit/af9b14e6b9f7d8b61f44b7824c0d268f6481c745))
* **scripts:** no A && B || C in checks, the helper smoke test as installed ([16213cd](https://github.com/pmoscode/SerMon/commit/16213cda7cf3aa4c6b574145128a71c4f357d352))
* **security:** bound kiosk rights, node lifecycle and retention (review C) ([7fb8849](https://github.com/pmoscode/SerMon/commit/7fb8849ebc869c5caaa1efd7d8f3b959c964364b))
* **server:** bound password hashing memory and count IPv6 per /64 ([c02a069](https://github.com/pmoscode/SerMon/commit/c02a06936aa7866c3199fbb34010099342dc47e3))
* **server:** bound the dashboards' reads and harden the anomaly worker ([d329f38](https://github.com/pmoscode/SerMon/commit/d329f384fc2ee12cb7c7626c21ea4621cebb6935))
* **server:** bound the size of every incoming message ([e4d53cb](https://github.com/pmoscode/SerMon/commit/e4d53cb839b9bf09ac02f7a4324b52efd13ac880))
* **server:** enforce the ingest sample rate, not only request it ([972c929](https://github.com/pmoscode/SerMon/commit/972c929d4904012e3d29d29d20959e2670d9aee9))
* **server:** give session times the precision of the database ([ff7b565](https://github.com/pmoscode/SerMon/commit/ff7b565fa4da98866f9ab68f97a02d1ee0d005c2))
* **server:** let live views time out and add superadmins only via the setup token ([8f582da](https://github.com/pmoscode/SerMon/commit/8f582daad75dd96ea9e2ccf204f59dc0ea1a6cc3))
* **server:** lock global accounts, reject foreign reads, bound streams per user ([552e3b1](https://github.com/pmoscode/SerMon/commit/552e3b11f50b3a11872bbe8765b97316a2e52c78))
* **server:** make the fill forecast independent of the platform ([3ab753d](https://github.com/pmoscode/SerMon/commit/3ab753d706852be9c4807a84adda040b8f09d9e1))
* **server:** module credentials only for running modules, configuration only for admins ([0212ae0](https://github.com/pmoscode/SerMon/commit/0212ae03d8b2715175bff918bf12f62ee6d71d7e))
* **server:** require a step-up to create enrollment tokens ([2fd19f1](https://github.com/pmoscode/SerMon/commit/2fd19f12aa8c5c01afe2ebc20a04a31077db5a26))
* **server:** reserve login attempts atomically before checking them ([4555b31](https://github.com/pmoscode/SerMon/commit/4555b31dde3b62891ab1b5d7a2adabfe307fdac2))
* **server:** send HSTS when the UI is served over HTTPS only ([7a6c397](https://github.com/pmoscode/SerMon/commit/7a6c397c30cd6501dff2864e997ad2552b5a9574))
* **server:** start without passkeys when no origin has a domain name ([24e96f1](https://github.com/pmoscode/SerMon/commit/24e96f15038f820700b024fcd655574eded1a95a))
* **server:** the anomaly worker gives its leases up when the server stops ([68e0949](https://github.com/pmoscode/SerMon/commit/68e09490aea6a8156186057c3b9dabc0dc842c68))
* **server:** the update orchestrator gives its leases up when it stops ([ba0158f](https://github.com/pmoscode/SerMon/commit/ba0158f73df2a67efc58830a07c94ed09c189e37))
* **server:** tighten certificate rotation and the agent identity check ([2780f04](https://github.com/pmoscode/SerMon/commit/2780f04504394b4a8ac1be4cb1b91d390aa582f0))
* **session:** ensure sessions end when certificates are revoked or expired ([995e2e4](https://github.com/pmoscode/SerMon/commit/995e2e43b2e9db3320e0ecd53fc40f5a6d39c085))
* the last findings of the M4 review ([208624b](https://github.com/pmoscode/SerMon/commit/208624bc7aeddeba259f10145f2b8f381728a69d))
* track the empty sys/block fixture directories and satisfy older shellcheck ([e4404c8](https://github.com/pmoscode/SerMon/commit/e4404c815b6dcf4855a073c43d45ddd700296437))
* **web:** close the open redirect via dot segments and unsafe help links ([46422d9](https://github.com/pmoscode/SerMon/commit/46422d97c7ff841514518f5ba92b2a5522ff9650))
* **web:** generate paraglide output before type checking ([03c1b75](https://github.com/pmoscode/SerMon/commit/03c1b7525e1c66d9bf6fb4976e1d1b543dbb7e6f))
* **web:** leave the module values to the server's check ([4585508](https://github.com/pmoscode/SerMon/commit/458550846a27f4af394e80838392651eb7a84d73))
* **web:** override vulnerable minimatch in typescript-eslint (GHSA-g3hv-75wg-m249) ([1741d2e](https://github.com/pmoscode/SerMon/commit/1741d2edeef3139d0434187d7da7cf63dadf5770))
* **web:** readable reasons of the module suggestions ([934a58d](https://github.com/pmoscode/SerMon/commit/934a58d92a9e23bfe28e55c69543b8d842c2098c))
* **web:** ship the full help texts as JSON instead of JavaScript ([270ddf2](https://github.com/pmoscode/SerMon/commit/270ddf27aa4467c84631a16d155ccd2c353e2fdf))
* **web:** yes/no charts end at yes and tick only no and yes ([12272f5](https://github.com/pmoscode/SerMon/commit/12272f570b862494b5bc1e87d6d1bfb35b3ff583))


### Performance

* **web:** load popovers on demand to make room in the page budget ([8eeaf8a](https://github.com/pmoscode/SerMon/commit/8eeaf8a881b6ed238de75f0acaafdb2e2fe2a9dc))
