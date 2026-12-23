## [2.52.10](https://github.com/device-management-toolkit/rps/compare/v2.52.9...v2.52.10) (2026-12-23)


### Bug Fixes

* **db:** match the domain suffix without regard to case ([#3112](https://github.com/device-management-toolkit/rps/issues/3112)) ([c22665b](https://github.com/device-management-toolkit/rps/commit/c22665b41c101389aa230077a1d736cc8bca75ed)), closes [device-management-toolkit/console#1509](https://github.com/device-management-toolkit/console/issues/1509)

## [2.52.9](https://github.com/device-management-toolkit/rps/compare/v2.52.8...v2.52.9) (2026-12-15)


### Bug Fixes

* **state-machine:** finish unconfiguration on AMT without HTTP proxy support ([#3083](https://github.com/device-management-toolkit/rps/issues/3083)) ([3b123b2](https://github.com/device-management-toolkit/rps/commit/3b123b2241f00d9dc10b044b45653ea3770385f8))

## [2.52.8](https://github.com/device-management-toolkit/rps/compare/v2.52.7...v2.52.8) (2026-12-14)


### Bug Fixes

* **activation:** store AMT password before it can be lost ([#3026](https://github.com/device-management-toolkit/rps/issues/3026)) ([e0ac3ab](https://github.com/device-management-toolkit/rps/commit/e0ac3ab3d927bdff7705cec6f713f74aadf9a9a7)), closes [#2990](https://github.com/device-management-toolkit/rps/issues/2990)

## [2.52.7](https://github.com/device-management-toolkit/rps/compare/v2.52.6...v2.52.7) (2026-12-11)


### Bug Fixes

* **activation:** fail activation when device secret write fails ([c6d3532](https://github.com/device-management-toolkit/rps/commit/c6d35326c0511768905f1ed29d54ab4dcf33f7eb)), closes [#2946](https://github.com/device-management-toolkit/rps/issues/2946)

## [2.52.6](https://github.com/device-management-toolkit/rps/compare/v2.52.5...v2.52.6) (2026-12-09)


### Bug Fixes

* **state-machine:** remove abandoned TLS certificates and key pairs ([#3046](https://github.com/device-management-toolkit/rps/issues/3046)) ([45d4b42](https://github.com/device-management-toolkit/rps/commit/45d4b424e82c3669cc9523232a70cf55c1b4d853)), closes [#3045](https://github.com/device-management-toolkit/rps/issues/3045)

## [2.52.5](https://github.com/device-management-toolkit/rps/compare/v2.52.4...v2.52.5) (2026-12-04)


### Bug Fixes

* **state-machine:** cancel MPS requests and guard credential writes ([#3077](https://github.com/device-management-toolkit/rps/issues/3077)) ([75a849c](https://github.com/device-management-toolkit/rps/commit/75a849c52ba6d30904ec29ac58fd4cde50126a98)), closes [#3057](https://github.com/device-management-toolkit/rps/issues/3057) [#3057](https://github.com/device-management-toolkit/rps/issues/3057)
* **state-machine:** cancel TLS and assistant waits on disconnect ([#3076](https://github.com/device-management-toolkit/rps/issues/3076)) ([d6fda0e](https://github.com/device-management-toolkit/rps/commit/d6fda0e363498950823979d8fb9d8052796e1c9a))

## [2.52.4](https://github.com/device-management-toolkit/rps/compare/v2.52.3...v2.52.4) (2026-12-04)


### Bug Fixes

* **state-machine:** stop client actors and waits on disconnect ([#3065](https://github.com/device-management-toolkit/rps/issues/3065)) ([a1bd075](https://github.com/device-management-toolkit/rps/commit/a1bd0752d145d321637b2bc1727a075ccf86f37c)), closes [#3057](https://github.com/device-management-toolkit/rps/issues/3057) [#3057](https://github.com/device-management-toolkit/rps/issues/3057)

## [2.52.3](https://github.com/device-management-toolkit/rps/compare/v2.52.2...v2.52.3) (2026-12-04)


### Bug Fixes

* **state-machine:** clear settled request timeouts ([#3075](https://github.com/device-management-toolkit/rps/issues/3075)) ([d459c9e](https://github.com/device-management-toolkit/rps/commit/d459c9e403425b32a7fa8c014e69e369b4ebaeeb))

## [2.52.2](https://github.com/device-management-toolkit/rps/compare/v2.52.1...v2.52.2) (2026-12-04)


### Bug Fixes

* **activation:** bound final provisioning status persistence ([#3078](https://github.com/device-management-toolkit/rps/issues/3078)) ([4fc596b](https://github.com/device-management-toolkit/rps/commit/4fc596bd62fe1bb07bb1a9eade13031b6942938e))

## [2.52.1](https://github.com/device-management-toolkit/rps/compare/v2.52.0...v2.52.1) (2026-11-30)

# [2.52.0](https://github.com/device-management-toolkit/rps/compare/v2.51.0...v2.52.0) (2026-11-30)


### Features

* **utils:** name AMT return values using wsman-messages tables ([#3038](https://github.com/device-management-toolkit/rps/issues/3038)) ([2a3f4e7](https://github.com/device-management-toolkit/rps/commit/2a3f4e770f0387b17cee80fb6af18b42ea19115d)), closes [#2999](https://github.com/device-management-toolkit/rps/issues/2999)

# [2.51.0](https://github.com/device-management-toolkit/rps/compare/v2.50.0...v2.51.0) (2026-11-30)


### Features

* **maintenance:** report structured failure for maintenance tasks ([#3032](https://github.com/device-management-toolkit/rps/issues/3032)) ([29ebcf8](https://github.com/device-management-toolkit/rps/commit/29ebcf8c0ae3717b618128e1985b57f74d3c4de2)), closes [#2999](https://github.com/device-management-toolkit/rps/issues/2999) [#2999](https://github.com/device-management-toolkit/rps/issues/2999)

# [2.50.0](https://github.com/device-management-toolkit/rps/compare/v2.49.0...v2.50.0) (2026-11-30)


### Features

* **state-machine:** record failure code and step on component results ([#3031](https://github.com/device-management-toolkit/rps/issues/3031)) ([8f05c54](https://github.com/device-management-toolkit/rps/commit/8f05c54c1797a9397a434ace912e7f2c98474541)), closes [#2999](https://github.com/device-management-toolkit/rps/issues/2999)

# [2.49.0](https://github.com/device-management-toolkit/rps/compare/v2.48.3...v2.49.0) (2026-11-28)


### Features

* **activation:** report structured failure for activation and deactivation ([#3030](https://github.com/device-management-toolkit/rps/issues/3030)) ([df668c8](https://github.com/device-management-toolkit/rps/commit/df668c803743e7d42b8aa54da24f08e5ca7cdea5)), closes [#2999](https://github.com/device-management-toolkit/rps/issues/2999)

## [2.48.3](https://github.com/device-management-toolkit/rps/compare/v2.48.2...v2.48.3) (2026-11-26)


### Bug Fixes

* **activation:** recover digest challenges across provisioning steps ([#3040](https://github.com/device-management-toolkit/rps/issues/3040)) ([c2f5193](https://github.com/device-management-toolkit/rps/commit/c2f5193c05901de2ba41a73faeb01dbf012c0a2f))

## [2.48.2](https://github.com/device-management-toolkit/rps/compare/v2.48.1...v2.48.2) (2026-11-23)


### Performance Improvements

* **activation:** reuse verified TLS identity and provisioning inventory ([#3008](https://github.com/device-management-toolkit/rps/issues/3008)) ([85d857a](https://github.com/device-management-toolkit/rps/commit/85d857a20366f833d20f0d1e0004ca1cea40c06b))

## [2.48.1](https://github.com/device-management-toolkit/rps/compare/v2.48.0...v2.48.1) (2026-11-23)


### Performance Improvements

* **activation:** handle streamed TLS records and session closure ([#3039](https://github.com/device-management-toolkit/rps/issues/3039)) ([640aad5](https://github.com/device-management-toolkit/rps/commit/640aad55256a8025cb8ebae2036cd52348fec376))

# [2.48.0](https://github.com/device-management-toolkit/rps/compare/v2.47.0...v2.48.0) (2026-11-16)


### Features

* provision cert validation checks for root certificate self-signed and CA flags ([#2953](https://github.com/device-management-toolkit/rps/issues/2953)) ([fe57455](https://github.com/device-management-toolkit/rps/commit/fe5745543e369c9d36ba0b10770301b030c77bd6))

# [2.47.0](https://github.com/device-management-toolkit/rps/compare/v2.46.0...v2.47.0) (2026-11-16)


### Features

* **activation:** store host OS, serial number, and UPID in deviceInfo ([#3011](https://github.com/device-management-toolkit/rps/issues/3011)) ([173903f](https://github.com/device-management-toolkit/rps/commit/173903f65145db3858f7f3155154b6b8d052cbf2)), closes [device-management-toolkit/deployment#729](https://github.com/device-management-toolkit/deployment/issues/729)

# [2.46.0](https://github.com/device-management-toolkit/rps/compare/v2.45.0...v2.46.0) (2026-11-16)


### Features

* **activation:** verify AMT 22 DICE chains against the DCP DICE root ([#3009](https://github.com/device-management-toolkit/rps/issues/3009)) ([dda5f60](https://github.com/device-management-toolkit/rps/commit/dda5f60c992ef4b9b55d8356076c90288fdef94e))

# [2.45.0](https://github.com/device-management-toolkit/rps/compare/v2.44.0...v2.45.0) (2026-11-16)


### Features

* **activation:** reject an incompatible provisioning certificate chain before activation ([#3014](https://github.com/device-management-toolkit/rps/issues/3014)) ([484266d](https://github.com/device-management-toolkit/rps/commit/484266d741b8f174c0dc13fc8d563ae7f6692efa))

# [2.44.0](https://github.com/device-management-toolkit/rps/compare/v2.43.1...v2.44.0) (2026-11-16)


### Features

* **activation:** use weakAlgorithmsRemoved crypto settings and an ECC-384 leaf via Node crypto ([#2987](https://github.com/device-management-toolkit/rps/issues/2987)) ([335f7a0](https://github.com/device-management-toolkit/rps/commit/335f7a0cf367f095a605c5a5675138512de0c602))

## [2.43.1](https://github.com/device-management-toolkit/rps/compare/v2.43.0...v2.43.1) (2026-11-03)


### Bug Fixes

* **activation:** enable redirection listener for KVM-only profiles ([#2994](https://github.com/device-management-toolkit/rps/issues/2994)) ([c65c2ae](https://github.com/device-management-toolkit/rps/commit/c65c2ae533319c55347d0354b58f295a6c1c58f6))

# [2.43.0](https://github.com/device-management-toolkit/rps/compare/v2.42.0...v2.43.0) (2026-10-29)


### Features

* **secrets:** optional metadata on secret writes ([#2992](https://github.com/device-management-toolkit/rps/issues/2992)) ([7ecbf43](https://github.com/device-management-toolkit/rps/commit/7ecbf4336a3a697196e821ed4d6f77393b183c4f)), closes [#2945](https://github.com/device-management-toolkit/rps/issues/2945)

# [2.42.0](https://github.com/device-management-toolkit/rps/compare/v2.41.1...v2.42.0) (2026-10-27)


### Features

* **secrets:** add Google Cloud Secret Manager provider ([#2947](https://github.com/device-management-toolkit/rps/issues/2947)) ([5f18f66](https://github.com/device-management-toolkit/rps/commit/5f18f66714f0cdbcd4c8c4cbb231ccb1c3f79fa0)), closes [#2945](https://github.com/device-management-toolkit/rps/issues/2945)

## [2.41.1](https://github.com/device-management-toolkit/rps/compare/v2.41.0...v2.41.1) (2026-10-26)

# [2.41.0](https://github.com/device-management-toolkit/rps/compare/v2.40.2...v2.41.0) (2026-10-14)


### Features

* Add AMT Local Time Synchronization Support ([#2912](https://github.com/device-management-toolkit/rps/issues/2912)) ([c4a5695](https://github.com/device-management-toolkit/rps/commit/c4a5695bba51f3f2ddd2603100c56219cc28bcb7)), closes [#2905](https://github.com/device-management-toolkit/rps/issues/2905)

## [2.40.2](https://github.com/device-management-toolkit/rps/compare/v2.40.1...v2.40.2) (2026-09-21)

## [2.40.1](https://github.com/device-management-toolkit/rps/compare/v2.40.0...v2.40.1) (2026-08-26)

# [2.40.0](https://github.com/device-management-toolkit/rps/compare/v2.39.4...v2.40.0) (2026-08-21)


### Features

* **activation:** prevent orphaned MPS device records on re-provision ([#2873](https://github.com/device-management-toolkit/rps/issues/2873)) ([624c6d6](https://github.com/device-management-toolkit/rps/commit/624c6d6432abbf76c3a5bca25c416c3a12baa8dc))

## [2.39.4](https://github.com/device-management-toolkit/rps/compare/v2.39.3...v2.39.4) (2026-07-28)

## [2.39.3](https://github.com/device-management-toolkit/rps/compare/v2.39.2...v2.39.3) (2026-07-28)


### Bug Fixes

* **deps:** bump js-yaml from 5.2.1 to 5.2.2 ([#2842](https://github.com/device-management-toolkit/rps/issues/2842)) ([fc09b59](https://github.com/device-management-toolkit/rps/commit/fc09b5977d8b4026d9f3a549e6eb2e177b4ed622))

## [2.39.2](https://github.com/device-management-toolkit/rps/compare/v2.39.1...v2.39.2) (2026-07-10)


### Bug Fixes

* match error string with given domain suffix does not match any A… ([#2788](https://github.com/device-management-toolkit/rps/issues/2788)) ([bd2f122](https://github.com/device-management-toolkit/rps/commit/bd2f1228891b4c6d39f5131615c63d67ad25d6c3))

## [2.39.1](https://github.com/device-management-toolkit/rps/compare/v2.39.0...v2.39.1) (2026-07-01)

# [2.39.0](https://github.com/device-management-toolkit/rps/compare/v2.38.2...v2.39.0) (2026-07-01)


### Features

* **activation:** persist provisioning status to MPS deviceInfo ([#2771](https://github.com/device-management-toolkit/rps/issues/2771)) ([1a22e3b](https://github.com/device-management-toolkit/rps/commit/1a22e3b6ecb85f391d29ea79bb1ef7e2c489de7b)), closes [#2665](https://github.com/device-management-toolkit/rps/issues/2665) [#2665](https://github.com/device-management-toolkit/rps/issues/2665) [#2665](https://github.com/device-management-toolkit/rps/issues/2665)

## [2.38.2](https://github.com/device-management-toolkit/rps/compare/v2.38.1...v2.38.2) (2026-07-01)


### Bug Fixes

* **db:** dedupe profile wifi/proxy configs in Cartesian-product join ([#2770](https://github.com/device-management-toolkit/rps/issues/2770)) ([630f666](https://github.com/device-management-toolkit/rps/commit/630f666574c4c7913bd555def41f92bf68dc9679)), closes [#2665](https://github.com/device-management-toolkit/rps/issues/2665)

## [2.38.1](https://github.com/device-management-toolkit/rps/compare/v2.38.0...v2.38.1) (2026-07-01)


### Bug Fixes

* dedupe wifi/proxy added & failed status lists ([#2766](https://github.com/device-management-toolkit/rps/issues/2766)) ([2d5d9a3](https://github.com/device-management-toolkit/rps/commit/2d5d9a30632479d51637efe25509f2f6c47dc492))

# [2.38.0](https://github.com/device-management-toolkit/rps/compare/v2.37.0...v2.38.0) (2026-07-01)


### Features

* **activation:** stream real-time provisioning progress to rpc-go ([#2765](https://github.com/device-management-toolkit/rps/issues/2765)) ([4416fbb](https://github.com/device-management-toolkit/rps/commit/4416fbbfa4cd46494a7efd1ee5b0b073a4e3a86c)), closes [device-management-toolkit/rps#2665](https://github.com/device-management-toolkit/rps/issues/2665)

# [2.37.0](https://github.com/device-management-toolkit/rps/compare/v2.36.7...v2.37.0) (2026-07-01)


### Features

* **activation:** structured per-component provisioning result ([#2744](https://github.com/device-management-toolkit/rps/issues/2744)) ([47f1166](https://github.com/device-management-toolkit/rps/commit/47f1166fb5be9cd590694ef0e2787af347d80683)), closes [#2665](https://github.com/device-management-toolkit/rps/issues/2665)

## [2.36.7](https://github.com/device-management-toolkit/rps/compare/v2.36.6...v2.36.7) (2026-06-30)


### Bug Fixes

* Update the domain cert checking to cater for the edit of domain cert reupload ([#2757](https://github.com/device-management-toolkit/rps/issues/2757)) ([febfc0f](https://github.com/device-management-toolkit/rps/commit/febfc0ff632599fcf3391482c53ec25acf98426d))

## [2.36.6](https://github.com/device-management-toolkit/rps/compare/v2.36.5...v2.36.6) (2026-06-17)


### Bug Fixes

* **activation:** don't retry one-shot ACM activation calls on timeout ([#2743](https://github.com/device-management-toolkit/rps/issues/2743)) ([0602b24](https://github.com/device-management-toolkit/rps/commit/0602b24e161a7f3be67969a0b93730a5be9fcb1c))

## [2.36.5](https://github.com/device-management-toolkit/rps/compare/v2.36.4...v2.36.5) (2026-06-03)

## [2.36.4](https://github.com/device-management-toolkit/rps/compare/v2.36.3...v2.36.4) (2026-05-26)


### Bug Fixes

* **api:** allow profile PATCH without passwords ([#2715](https://github.com/device-management-toolkit/rps/issues/2715)) ([7d77f64](https://github.com/device-management-toolkit/rps/commit/7d77f641e5a50cd2a384f145d5d6f4149fd0221e))

## [2.36.3](https://github.com/device-management-toolkit/rps/compare/v2.36.2...v2.36.3) (2026-05-11)


### Bug Fixes

* harden post CCM TLS rollover and retry behavior ([#2691](https://github.com/device-management-toolkit/rps/issues/2691)) ([0576cca](https://github.com/device-management-toolkit/rps/commit/0576ccaec4c98dd00149df94e86da248b9899992))

## [2.36.2](https://github.com/device-management-toolkit/rps/compare/v2.36.1...v2.36.2) (2026-04-30)


### Bug Fixes

* address negative serial numbers generated ~20% of the time ([#2690](https://github.com/device-management-toolkit/rps/issues/2690)) ([aa30c80](https://github.com/device-management-toolkit/rps/commit/aa30c80eafb33f9c9a92de9a0366020f2587c1e0))

## [2.36.1](https://github.com/device-management-toolkit/rps/compare/v2.36.0...v2.36.1) (2026-04-29)


### Bug Fixes

* enable AMT legacy TLS compatibility and post-TLS reject by default ([#2689](https://github.com/device-management-toolkit/rps/issues/2689)) ([b9d4397](https://github.com/device-management-toolkit/rps/commit/b9d43976d8902de930bd57406e674fba8afeb3d2))

# [2.36.0](https://github.com/device-management-toolkit/rps/compare/v2.35.0...v2.36.0) (2026-04-28)


### Features

* improves tls tunnel flow ([#2683](https://github.com/device-management-toolkit/rps/issues/2683)) ([652d2bf](https://github.com/device-management-toolkit/rps/commit/652d2bf3997e06dd7ce8246954fc1fe494126428))

# [2.35.0](https://github.com/device-management-toolkit/rps/compare/v2.34.3...v2.35.0) (2026-04-24)


### Features

* add provisioning certificate validation checks ([#2686](https://github.com/device-management-toolkit/rps/issues/2686)) ([e473dda](https://github.com/device-management-toolkit/rps/commit/e473dda72429879f536aa6584287c7ee4917c8b0))

## [2.34.3](https://github.com/device-management-toolkit/rps/compare/v2.34.2...v2.34.3) (2026-04-22)


### Performance Improvements

* improves rpc to rps performance ([#2681](https://github.com/device-management-toolkit/rps/issues/2681)) ([79f9a53](https://github.com/device-management-toolkit/rps/commit/79f9a5370d518d79efbe7aeec8048d3dd6e9bb52))

## [2.34.2](https://github.com/device-management-toolkit/rps/compare/v2.34.1...v2.34.2) (2026-04-10)

## [2.34.1](https://github.com/device-management-toolkit/rps/compare/v2.34.0...v2.34.1) (2026-04-09)


### Bug Fixes

* return clear error for unsupported ECDSA/EC provisioning certificates ([#2604](https://github.com/device-management-toolkit/rps/issues/2604)) ([35d4840](https://github.com/device-management-toolkit/rps/commit/35d484017b1b8428e53eef3c550a75da2a843298)), closes [#2505](https://github.com/device-management-toolkit/rps/issues/2505)

# [2.34.0](https://github.com/device-management-toolkit/rps/compare/v2.33.1...v2.34.0) (2026-04-02)


### Features

* adds support for E2E TLS connection between AMT and RPS ([#2598](https://github.com/device-management-toolkit/rps/issues/2598)) ([73baf43](https://github.com/device-management-toolkit/rps/commit/73baf4318b23b8ed1d9ad2e5749b5fcce5bc9346))

## [2.33.1](https://github.com/device-management-toolkit/rps/compare/v2.33.0...v2.33.1) (2026-03-30)


### Bug Fixes

* tighten CIRA config name validation to prevent 500 errors ([#2635](https://github.com/device-management-toolkit/rps/issues/2635)) ([3ebeae6](https://github.com/device-management-toolkit/rps/commit/3ebeae64f304a15e5c94788c7e221bd3132bc73d)), closes [#2599](https://github.com/device-management-toolkit/rps/issues/2599)

# [2.33.0](https://github.com/device-management-toolkit/rps/compare/v2.32.2...v2.33.0) (2026-03-30)


### Features

* validate root certificate exists in provisioning cert ([#2627](https://github.com/device-management-toolkit/rps/issues/2627)) ([62315a7](https://github.com/device-management-toolkit/rps/commit/62315a76ac3d8a15e8fbc37ea06a6616c5bc8573))

## [2.32.2](https://github.com/device-management-toolkit/rps/compare/v2.32.1...v2.32.2) (2026-03-24)


### Bug Fixes

* ACM activation fails when device FQDN has more segments than stored domain suffix ([#2622](https://github.com/device-management-toolkit/rps/issues/2622)) ([e360876](https://github.com/device-management-toolkit/rps/commit/e360876bc9db288cb9288ab632029350cc09ffb2))

## [2.32.1](https://github.com/device-management-toolkit/rps/compare/v2.32.0...v2.32.1) (2026-03-23)


### Bug Fixes

* derive sharedStaticIP from DHCPEnabled in profile export ([#2618](https://github.com/device-management-toolkit/rps/issues/2618)) ([e86a250](https://github.com/device-management-toolkit/rps/commit/e86a250cb1e42243a047bc4549a987ade60ecba5))

# [2.32.0](https://github.com/device-management-toolkit/rps/compare/v2.31.4...v2.32.0) (2026-03-18)


### Features

* adds support for E2E TLS connection between AMT and RPS ([0a60ff3](https://github.com/device-management-toolkit/rps/commit/0a60ff3cf4242ba6bef6bf3e413210588b9eaabf))

## [2.31.4](https://github.com/device-management-toolkit/rps/compare/v2.31.3...v2.31.4) (2026-03-11)

## [2.31.3](https://github.com/device-management-toolkit/rps/compare/v2.31.2...v2.31.3) (2026-02-18)


### Bug Fixes

* always use sha256 in createSignedString for firmware compatibility ([#2537](https://github.com/device-management-toolkit/rps/issues/2537)) ([8fc2c95](https://github.com/device-management-toolkit/rps/commit/8fc2c952985b4f655954ac9fd8bdc6dcefbec44a))

## [2.31.2](https://github.com/device-management-toolkit/rps/compare/v2.31.1...v2.31.2) (2026-01-16)


### Bug Fixes

* **activation:** check upgrade result before reporting ACM activation success ([#2503](https://github.com/device-management-toolkit/rps/issues/2503)) ([765cb93](https://github.com/device-management-toolkit/rps/commit/765cb932bbf87bdd0e63d2a71827fb953fd4a03c))

## [2.31.1](https://github.com/device-management-toolkit/rps/compare/v2.31.0...v2.31.1) (2026-01-08)

# [2.31.0](https://github.com/device-management-toolkit/rps/compare/v2.30.4...v2.31.0) (2025-12-29)


### Features

* Support for SHA384 Provisioning Certificates for RPS ([#2434](https://github.com/device-management-toolkit/rps/issues/2434)) ([01650c3](https://github.com/device-management-toolkit/rps/commit/01650c34ebf2778c6e3a77bfdfb809baf73ea857))

## [2.30.4](https://github.com/device-management-toolkit/rps/compare/v2.30.3...v2.30.4) (2025-12-16)

## [2.30.3](https://github.com/device-management-toolkit/rps/compare/v2.30.2...v2.30.3) (2025-11-28)


### Bug Fixes

* Update the AMT Domain Profile Name to only support letters, numbers, underscores and hyphens ([#2425](https://github.com/device-management-toolkit/rps/issues/2425)) ([c00a8db](https://github.com/device-management-toolkit/rps/commit/c00a8dbd4081340dd0332430f828c857af463a07))

## [2.30.2](https://github.com/device-management-toolkit/rps/compare/v2.30.1...v2.30.2) (2025-11-06)

## [2.30.1](https://github.com/device-management-toolkit/rps/compare/v2.30.0...v2.30.1) (2025-11-05)


### Bug Fixes

* add coexistence check for profile share ([#2401](https://github.com/device-management-toolkit/rps/issues/2401)) ([790ffdd](https://github.com/device-management-toolkit/rps/commit/790ffddbb899b50141ce9950a54fda91cedc89c8))

# [2.30.0](https://github.com/device-management-toolkit/rps/compare/v2.29.1...v2.30.0) (2025-11-05)


### Features

* extend max retransmission setting for WiFi network configuration ([#2390](https://github.com/device-management-toolkit/rps/issues/2390)) ([39ee524](https://github.com/device-management-toolkit/rps/commit/39ee524cf44e7b3dc50c94010ea6981bcb7768b4))

## [2.29.1](https://github.com/device-management-toolkit/rps/compare/v2.29.0...v2.29.1) (2025-10-13)


### Bug Fixes

* Local ipsync and wifisync configurations ([#2375](https://github.com/device-management-toolkit/rps/issues/2375)) ([36f1272](https://github.com/device-management-toolkit/rps/commit/36f1272a46dc3e31fb3e60c4fe40dff027f40d23))

# [2.29.0](https://github.com/device-management-toolkit/rps/compare/v2.28.0...v2.29.0) (2025-10-10)


### Features

* adds UEFIWiFiSyncEnabled for OCR ([#2319](https://github.com/device-management-toolkit/rps/issues/2319)) ([9b799a9](https://github.com/device-management-toolkit/rps/commit/9b799a943e7732e4479f37818f30668c4703fb91))

# [2.28.0](https://github.com/device-management-toolkit/rps/compare/v2.27.1...v2.28.0) (2025-10-08)


### Features

* enable http proxy for cira ([#2352](https://github.com/device-management-toolkit/rps/issues/2352)) ([5b9ede0](https://github.com/device-management-toolkit/rps/commit/5b9ede0dedac2cbbdbb7e24254359404fca836bd))

## [2.27.1](https://github.com/device-management-toolkit/rps/compare/v2.27.0...v2.27.1) (2025-08-20)


### Bug Fixes

* apply localWifiSyncEnabled value from profile instead of defaulting ([#2287](https://github.com/device-management-toolkit/rps/issues/2287)) ([c63b3c0](https://github.com/device-management-toolkit/rps/commit/c63b3c0a41535774585b93b9207c94ea71dee09e))

# [2.27.0](https://github.com/device-management-toolkit/rps/compare/v2.26.0...v2.27.0) (2025-06-30)


### Features

* allow specifying path to ssl certs for postgres ([#2176](https://github.com/device-management-toolkit/rps/issues/2176)) ([04b34eb](https://github.com/device-management-toolkit/rps/commit/04b34eb51ee00978035417577f37d877e7a97ea6))

# [2.26.0](https://github.com/device-management-toolkit/rps/compare/v2.25.1...v2.26.0) (2025-06-30)


### Features

* **api:** add export endpoint for local ([a0be4c5](https://github.com/device-management-toolkit/rps/commit/a0be4c5082972bfc3467e18253496a705e69ca7e))
* enable export endpoint ([7615649](https://github.com/device-management-toolkit/rps/commit/7615649afb49ade581794a23012391e172a49a86))

## [2.25.1](https://github.com/device-management-toolkit/rps/compare/v2.25.0...v2.25.1) (2025-06-05)


### Bug Fixes

* deactivates when shbc acm fails ([#2167](https://github.com/device-management-toolkit/rps/issues/2167)) ([fe47416](https://github.com/device-management-toolkit/rps/commit/fe474162893e6cc13c4befabfbdec28d5224a3c4))

# [2.25.0](https://github.com/device-management-toolkit/rps/compare/v2.24.0...v2.25.0) (2025-06-02)


### Features

* Secure host based configuration acm ([#2164](https://github.com/device-management-toolkit/rps/issues/2164)) ([a2c82cf](https://github.com/device-management-toolkit/rps/commit/a2c82cfceb74204d51975f1b5bfb4ff9462321c5))

# [2.24.0](https://github.com/device-management-toolkit/rps/compare/v2.23.1...v2.24.0) (2025-03-17)


### Features

* enable multiarch build ([80f19cc](https://github.com/device-management-toolkit/rps/commit/80f19cc496ea1c6cf45c86cf287c7b4bb00a4288))

## [2.23.1](https://github.com/device-management-toolkit/rps/compare/v2.23.0...v2.23.1) (2025-03-10)

# [2.23.0](https://github.com/device-management-toolkit/rps/compare/v2.22.15...v2.23.0) (2025-03-10)


### Features

* **docker:** add support for devcontainer ([#2025](https://github.com/device-management-toolkit/rps/issues/2025)) ([9cb7249](https://github.com/device-management-toolkit/rps/commit/9cb724929b782657627625cca5f0ab976f2cac35))

## [2.22.15](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.14...v2.22.15) (2025-01-09)


### Bug Fixes

* cira disconnect ([#1910](https://github.com/open-amt-cloud-toolkit/rps/issues/1910)) ([fe86a7a](https://github.com/open-amt-cloud-toolkit/rps/commit/fe86a7a58720e3453939919a19556fa552e1b9d6))

## [2.22.14](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.13...v2.22.14) (2024-11-14)

## [2.22.13](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.12...v2.22.13) (2024-11-08)

## [2.22.12](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.11...v2.22.12) (2024-09-24)


### Bug Fixes

* add tenantid to ieee8021x db queries ([#1812](https://github.com/open-amt-cloud-toolkit/rps/issues/1812)) ([f559ce8](https://github.com/open-amt-cloud-toolkit/rps/commit/f559ce8ce319532ced15efc1bff62bdf59257cda)), closes [#1811](https://github.com/open-amt-cloud-toolkit/rps/issues/1811) [#1807](https://github.com/open-amt-cloud-toolkit/rps/issues/1807)

## [2.22.11](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.10...v2.22.11) (2024-08-13)

### Bug Fixes

- cira connection in static ip environment ([#1747](https://github.com/open-amt-cloud-toolkit/rps/issues/1747)) ([09be848](https://github.com/open-amt-cloud-toolkit/rps/commit/09be84855f09df34eb6ffc3504ae73b4d7fe9c88))

## [2.22.10](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.9...v2.22.10) (2024-08-12)

## [2.22.9](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.8...v2.22.9) (2024-08-02)

### Bug Fixes

- abnormal websocket closure post ccm ([#1727](https://github.com/open-amt-cloud-toolkit/rps/issues/1727)) ([755aa02](https://github.com/open-amt-cloud-toolkit/rps/commit/755aa0222fbdabf477433aabf49bcc53088ed050))

## [2.22.8](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.7...v2.22.8) (2024-07-15)

## [2.22.7](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.6...v2.22.7) (2024-06-06)

## [2.22.6](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.5...v2.22.6) (2024-05-13)

## [2.22.5](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.4...v2.22.5) (2024-04-29)

### Bug Fixes

- edit domain api cert expiry date returning null ([#1531](https://github.com/open-amt-cloud-toolkit/rps/issues/1531)) ([4eee76b](https://github.com/open-amt-cloud-toolkit/rps/commit/4eee76b9e0eafac39590d17ac517503d729bfb24))

## [2.22.4](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.3...v2.22.4) (2024-04-08)

## [2.22.3](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.2...v2.22.3) (2024-03-11)

## [2.22.2](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.1...v2.22.2) (2024-02-14)

### Bug Fixes

- **db:** adds create database to init.sql ([a1eee8b](https://github.com/open-amt-cloud-toolkit/rps/commit/a1eee8b6ed12348c892edf74edc95124f0193174))

## [2.22.1](https://github.com/open-amt-cloud-toolkit/rps/compare/v2.22.0...v2.22.1) (2024-02-08)

### Bug Fixes

- update build tasks ([#1457](https://github.com/open-amt-cloud-toolkit/rps/issues/1457)) ([6d8a2f9](https://github.com/open-amt-cloud-toolkit/rps/commit/6d8a2f9471432159803f3e25d71db83d33119603))

<a name="2.22.0"></a>

## [2.22.0] - 2023-12-13

### Build

- **deps:** bump github/codeql-action from 2.22.9 to 2.22.10 ([#1362](https://github.com/open-amt-cloud-toolkit/rps/issues/1362)) (#18147f2)
- **deps:** bump mqtt from 5.3.2 to 5.3.3 ([#1348](https://github.com/open-amt-cloud-toolkit/rps/issues/1348)) (#cd25cd1)
- **deps:** bump ws from 8.14.2 to 8.15.1 ([#1364](https://github.com/open-amt-cloud-toolkit/rps/issues/1364)) (#772c5c9)
- **deps:** bump alpine from `34871e7` to `51b6726` ([#1355](https://github.com/open-amt-cloud-toolkit/rps/issues/1355)) (#0b39d3f)
- **deps:** bump github/codeql-action from 2.22.8 to 2.22.9 ([#1353](https://github.com/open-amt-cloud-toolkit/rps/issues/1353)) (#e51dfe9)
- **deps:** bump aquasecurity/trivy-action from 0.14.0 to 0.15.0 ([#1343](https://github.com/open-amt-cloud-toolkit/rps/issues/1343)) (#f9ba8a4)
- **deps:** bump mqtt from 5.3.1 to 5.3.2 ([#1347](https://github.com/open-amt-cloud-toolkit/rps/issues/1347)) (#581a787)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 6.13.2 to 6.14.0 ([#1360](https://github.com/open-amt-cloud-toolkit/rps/issues/1360)) (#b782ab8)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.10.3 to 20.10.4 ([#1350](https://github.com/open-amt-cloud-toolkit/rps/issues/1350)) (#a846fe9)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1363](https://github.com/open-amt-cloud-toolkit/rps/issues/1363)) (#967b642)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 6.13.1 to 6.13.2 ([#1345](https://github.com/open-amt-cloud-toolkit/rps/issues/1345)) (#81e029f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1346](https://github.com/open-amt-cloud-toolkit/rps/issues/1346)) (#ccaff94)

### Ci

- update package.json and changelog (#88351fb)

### Feat

- add wifi sync enable to profiles table ([#1334](https://github.com/open-amt-cloud-toolkit/rps/issues/1334)) (#dcb3a4c)

### Fix

- message when changing password on TLS device ([#1352](https://github.com/open-amt-cloud-toolkit/rps/issues/1352)) (#4c0be33)

<a name="2.21.2"></a>

## [2.21.2] - 2023-12-04

### Build

- **deps:** bump alpine from `eece025` to `34871e7` ([#1335](https://github.com/open-amt-cloud-toolkit/rps/issues/1335)) (#4b9d9eb)
- **deps-dev:** bump eslint from 8.54.0 to 8.55.0 ([#1338](https://github.com/open-amt-cloud-toolkit/rps/issues/1338)) (#0caa013)
- **deps-dev:** bump nodemon from 3.0.1 to 3.0.2 ([#1337](https://github.com/open-amt-cloud-toolkit/rps/issues/1337)) (#db70cc9)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.10.1 to 20.10.3 ([#1336](https://github.com/open-amt-cloud-toolkit/rps/issues/1336)) (#5df714b)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.10.0 to 20.10.1 ([#1331](https://github.com/open-amt-cloud-toolkit/rps/issues/1331)) (#4f6f29a)

### Ci

- automatically update package.json version during release process ([#1333](https://github.com/open-amt-cloud-toolkit/rps/issues/1333)) (#4655e15)

### Fix

- update build tasks, package.json and changelog (#e0752dd)

<a name="v2.21.1"></a>

## [v2.21.1] - 2023-11-29

### Build

- **deps:** bump mqtt from 5.3.0 to 5.3.1 ([#1329](https://github.com/open-amt-cloud-toolkit/rps/issues/1329)) (#7c91641)
- **deps:** bump github/codeql-action from 2.22.7 to 2.22.8 ([#1324](https://github.com/open-amt-cloud-toolkit/rps/issues/1324)) (#42b67be)
- **deps-dev:** bump eslint-config-standard-with-typescript from 39.1.1 to 40.0.0 ([#1317](https://github.com/open-amt-cloud-toolkit/rps/issues/1317)) (#6564c34)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 6.12.0 to 6.13.1 ([#1327](https://github.com/open-amt-cloud-toolkit/rps/issues/1327)) (#ba1227e)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1328](https://github.com/open-amt-cloud-toolkit/rps/issues/1328)) (#0e50115)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.9.4 to 20.10.0 ([#1325](https://github.com/open-amt-cloud-toolkit/rps/issues/1325)) (#a8ee45d)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.9 to 1.3.10 ([#1318](https://github.com/open-amt-cloud-toolkit/rps/issues/1318)) (#e6e8521)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1319](https://github.com/open-amt-cloud-toolkit/rps/issues/1319)) (#836e726)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.9.2 to 20.9.4 ([#1323](https://github.com/open-amt-cloud-toolkit/rps/issues/1323)) (#d97e97a)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.5.9 to 8.5.10 ([#1320](https://github.com/open-amt-cloud-toolkit/rps/issues/1320)) (#e9d401a)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 6.11.0 to 6.12.0 ([#1321](https://github.com/open-amt-cloud-toolkit/rps/issues/1321)) (#ac2ef5a)

### Ci

- adds persist-credentials:false to checkout (#8a87687)

### Fix

- update build tasks, package.json and changelog ([#1330](https://github.com/open-amt-cloud-toolkit/rps/issues/1330)) (#a420040)

<a name="v2.21.0"></a>

## [v2.21.0] - 2023-11-20

### Build

- bump eslint-config-standard-with-typescript to 39.1.1 ([#1310](https://github.com/open-amt-cloud-toolkit/rps/issues/1310)) (#9ec8a07)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#1299](https://github.com/open-amt-cloud-toolkit/rps/issues/1299)) (#bb9ff88)
- **deps:** bump mqtt from 5.2.2 to 5.3.0 ([#1316](https://github.com/open-amt-cloud-toolkit/rps/issues/1316)) (#5f14e34)
- **deps:** bump step-security/harden-runner from 2.6.0 to 2.6.1 ([#1313](https://github.com/open-amt-cloud-toolkit/rps/issues/1313)) (#7af916c)
- **deps:** bump github/codeql-action from 2.22.6 to 2.22.7 ([#1312](https://github.com/open-amt-cloud-toolkit/rps/issues/1312)) (#8bb5a0a)
- **deps:** bump mqtt from 5.1.4 to 5.2.0 ([#1301](https://github.com/open-amt-cloud-toolkit/rps/issues/1301)) (#5487971)
- **deps:** bump mqtt from 5.2.1 to 5.2.2 ([#1305](https://github.com/open-amt-cloud-toolkit/rps/issues/1305)) (#6bd6b6a)
- **deps:** bump mqtt from 5.2.0 to 5.2.1 ([#1303](https://github.com/open-amt-cloud-toolkit/rps/issues/1303)) (#3dd3c47)
- **deps:** bump github/codeql-action from 2.22.5 to 2.22.6 ([#1307](https://github.com/open-amt-cloud-toolkit/rps/issues/1307)) (#34e7092)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.9.1 to 20.9.2 ([#1314](https://github.com/open-amt-cloud-toolkit/rps/issues/1314)) (#d8ac96f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin from 5.61.0 to 6.11.0 ([#1308](https://github.com/open-amt-cloud-toolkit/rps/issues/1308)) (#0bc4481)
- **deps-dev:** removed remove ([#1309](https://github.com/open-amt-cloud-toolkit/rps/issues/1309)) (#6cf8efe)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.9.0 to 20.9.1 ([#1311](https://github.com/open-amt-cloud-toolkit/rps/issues/1311)) (#74155e7)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.10.8 to 8.10.9 ([#1296](https://github.com/open-amt-cloud-toolkit/rps/issues/1296)) (#266dbd4)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.10 to 20.9.0 ([#1297](https://github.com/open-amt-cloud-toolkit/rps/issues/1297)) (#3202fed)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.5.8 to 8.5.9 ([#1298](https://github.com/open-amt-cloud-toolkit/rps/issues/1298)) (#aeda40a)
- **deps-dev:** bump eslint from 8.53.0 to 8.54.0 ([#1315](https://github.com/open-amt-cloud-toolkit/rps/issues/1315)) (#8bad8e5)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.8 to 1.3.9 ([#1300](https://github.com/open-amt-cloud-toolkit/rps/issues/1300)) (#ebcba54)

### Ci

- release action updates version and changelog ([#1304](https://github.com/open-amt-cloud-toolkit/rps/issues/1304)) (#b6cb964)

### Feat

- add timestamp to device info data ([#1302](https://github.com/open-amt-cloud-toolkit/rps/issues/1302)) (#5dd3e3a)

<a name="v2.20.0"></a>

## [v2.20.0] - 2023-11-07

### Build

- **deps:** bump aquasecurity/trivy-action from 0.13.1 to 0.14.0 ([#1294](https://github.com/open-amt-cloud-toolkit/rps/issues/1294)) (#6bbdee0)
- **deps:** bump wagoid/commitlint-github-action from 5.4.3 to 5.4.4 ([#1286](https://github.com/open-amt-cloud-toolkit/rps/issues/1286)) (#0a64507)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.20 to 4.17.21 ([#1291](https://github.com/open-amt-cloud-toolkit/rps/issues/1291)) (#38895ea)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.10.7 to 8.10.8 ([#1292](https://github.com/open-amt-cloud-toolkit/rps/issues/1292)) (#a58f493)
- **deps-dev:** bump eslint from 8.52.0 to 8.53.0 ([#1290](https://github.com/open-amt-cloud-toolkit/rps/issues/1290)) (#72e80fe)
- **deps-dev:** bump sinon from 17.0.0 to 17.0.1 ([#1285](https://github.com/open-amt-cloud-toolkit/rps/issues/1285)) (#928d341)

### Ci

- updated repo for release automation ([#1289](https://github.com/open-amt-cloud-toolkit/rps/issues/1289)) (#5861081)

### Feat

- adds release trigger to security report (#50fbc64)

<a name="2.19.1"></a>

## [2.19.1] - 2023-11-01

### Build

- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#1281](https://github.com/open-amt-cloud-toolkit/rps/issues/1281)) (#59a9629)
- **deps:** bump mqtt from 5.1.3 to 5.1.4 ([#1283](https://github.com/open-amt-cloud-toolkit/rps/issues/1283)) (#fd5e2d1)
- **deps:** bump aquasecurity/trivy-action from 0.13.0 to 0.13.1 ([#1284](https://github.com/open-amt-cloud-toolkit/rps/issues/1284)) (#5a0d39e)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.9 to 20.8.10 ([#1282](https://github.com/open-amt-cloud-toolkit/rps/issues/1282)) (#d479f69)
- **docker:** update node image to 20 (#44b8920)

### Ci

- update to node 20 (#6b5e60b)

### Fix

- package version and changelog (#1c7f191)

<a name="v2.19.0"></a>

## [v2.19.0] - 2023-10-30

### Build

- **deps:** bump aquasecurity/trivy-action from 0.12.0 to 0.13.0 (#9761eb6)
- **deps:** bump github/codeql-action from 2.22.4 to 2.22.5 ([#1280](https://github.com/open-amt-cloud-toolkit/rps/issues/1280)) (#25cfe51)

### Feat

- adds expiration date to prov cert ([#1234](https://github.com/open-amt-cloud-toolkit/rps/issues/1234)) (#d6a41cb)

<a name="v2.18.0"></a>

## [v2.18.0] - 2023-10-26

### Build

- **deps:** bump http-z from 6.1.2 to 7.0.0 ([#1263](https://github.com/open-amt-cloud-toolkit/rps/issues/1263)) (#46610ae)
- **deps:** bump mqtt from 5.1.2 to 5.1.3 ([#1271](https://github.com/open-amt-cloud-toolkit/rps/issues/1271)) (#0f79a17)
- **deps:** bump xstate from 4.38.2 to 4.38.3 ([#1273](https://github.com/open-amt-cloud-toolkit/rps/issues/1273)) (#c273019)
- **deps:** bump github/codeql-action from 2.22.3 to 2.22.4 ([#1267](https://github.com/open-amt-cloud-toolkit/rps/issues/1267)) (#8e8fe0f)
- **deps:** bump actions/checkout from 4.1.0 to 4.1.1 ([#1260](https://github.com/open-amt-cloud-toolkit/rps/issues/1260)) (#5ea7bfe)
- **deps:** bump ossf/scorecard-action from 2.3.0 to 2.3.1 ([#1276](https://github.com/open-amt-cloud-toolkit/rps/issues/1276)) (#e11a6fc)
- **deps:** bump actions/setup-node from 3.8.1 to 4.0.0 ([#1270](https://github.com/open-amt-cloud-toolkit/rps/issues/1270)) (#6704b62)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.5.7 to 8.5.8 ([#1264](https://github.com/open-amt-cloud-toolkit/rps/issues/1264)) (#edc8c64)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.10.5 to 8.10.7 ([#1262](https://github.com/open-amt-cloud-toolkit/rps/issues/1262)) (#da505a9)
- **deps-dev:** bump eslint-plugin-import from 2.28.1 to 2.29.0 ([#1275](https://github.com/open-amt-cloud-toolkit/rps/issues/1275)) (#16becd2)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.7 to 20.8.8 ([#1274](https://github.com/open-amt-cloud-toolkit/rps/issues/1274)) (#200a070)
- **deps-dev:** bump eslint from 8.51.0 to 8.52.0 ([#1268](https://github.com/open-amt-cloud-toolkit/rps/issues/1268)) (#1f9a49e)
- **deps-dev:** bump sinon from 16.1.0 to 17.0.0 ([#1269](https://github.com/open-amt-cloud-toolkit/rps/issues/1269)) (#036e757)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.19 to 4.17.20 ([#1257](https://github.com/open-amt-cloud-toolkit/rps/issues/1257)) (#2565e97)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.7 to 1.3.8 ([#1258](https://github.com/open-amt-cloud-toolkit/rps/issues/1258)) (#cd70f87)
- **deps-dev:** bump [@babel](https://github.com/babel)/traverse from 7.20.13 to 7.23.2 ([#1261](https://github.com/open-amt-cloud-toolkit/rps/issues/1261)) (#1b19e8b)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.5 to 20.8.7 ([#1259](https://github.com/open-amt-cloud-toolkit/rps/issues/1259)) (#f4bcacc)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.8 to 20.8.9 ([#1279](https://github.com/open-amt-cloud-toolkit/rps/issues/1279)) (#fd3bff9)

### Feat

- add device info mantenance ([#1277](https://github.com/open-amt-cloud-toolkit/rps/issues/1277)) (#daea900)

<a name="v2.17.1"></a>

## [v2.17.1] - 2023-10-18

### Fix

- store dnssuffix into db ([#1256](https://github.com/open-amt-cloud-toolkit/rps/issues/1256)) (#39f2192)

<a name="v2.17.0"></a>

## [v2.17.0] - 2023-10-17

### Build

- removes jenkinsfile ([#1229](https://github.com/open-amt-cloud-toolkit/rps/issues/1229)) (#86c717b)
- **deps:** bump mqtt from 5.1.0 to 5.1.1 ([#1240](https://github.com/open-amt-cloud-toolkit/rps/issues/1240)) (#8172d9d)
- **deps:** bump github/codeql-action from 2.21.8 to 2.21.9 ([#1226](https://github.com/open-amt-cloud-toolkit/rps/issues/1226)) (#aaf6246)
- **deps:** bump alpine from `7144f7b` to `eece025` ([#1227](https://github.com/open-amt-cloud-toolkit/rps/issues/1227)) (#37530ca)
- **deps:** bump github/codeql-action from 2.22.1 to 2.22.2 ([#1252](https://github.com/open-amt-cloud-toolkit/rps/issues/1252)) (#49e015d)
- **deps:** bump step-security/harden-runner from 2.5.1 to 2.6.0 ([#1230](https://github.com/open-amt-cloud-toolkit/rps/issues/1230)) (#0ce5fc7)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#1233](https://github.com/open-amt-cloud-toolkit/rps/issues/1233)) (#65d9552)
- **deps:** bump mqtt from 5.1.1 to 5.1.2 ([#1246](https://github.com/open-amt-cloud-toolkit/rps/issues/1246)) (#d376f2a)
- **deps:** bump mqtt from 5.0.5 to 5.1.0 ([#1232](https://github.com/open-amt-cloud-toolkit/rps/issues/1232)) (#f25d6ec)
- **deps:** bump github/codeql-action from 2.22.2 to 2.22.3 ([#1253](https://github.com/open-amt-cloud-toolkit/rps/issues/1253)) (#3aa9f30)
- **deps:** bump github/codeql-action from 2.22.0 to 2.22.1 ([#1243](https://github.com/open-amt-cloud-toolkit/rps/issues/1243)) (#4b391e6)
- **deps:** bump ossf/scorecard-action from 2.2.0 to 2.3.0 ([#1237](https://github.com/open-amt-cloud-toolkit/rps/issues/1237)) (#c06ed85)
- **deps:** bump github/codeql-action from 2.21.9 to 2.22.0 ([#1238](https://github.com/open-amt-cloud-toolkit/rps/issues/1238)) (#feb8b71)
- **deps:** bump winston from 3.10.0 to 3.11.0 ([#1239](https://github.com/open-amt-cloud-toolkit/rps/issues/1239)) (#b902b10)
- **deps:** bump actions/checkout from 4.0.0 to 4.1.0 ([#1222](https://github.com/open-amt-cloud-toolkit/rps/issues/1222)) (#2d7dded)
- **deps-dev:** bump eslint from 8.50.0 to 8.51.0 ([#1241](https://github.com/open-amt-cloud-toolkit/rps/issues/1241)) (#3883f11)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.2 to 20.8.3 ([#1242](https://github.com/open-amt-cloud-toolkit/rps/issues/1242)) (#178193c)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.3 to 20.8.4 ([#1244](https://github.com/open-amt-cloud-toolkit/rps/issues/1244)) (#27d7f60)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.6 to 1.3.7 ([#1245](https://github.com/open-amt-cloud-toolkit/rps/issues/1245)) (#09fa70d)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.10.3 to 8.10.4 ([#1247](https://github.com/open-amt-cloud-toolkit/rps/issues/1247)) (#6691c29)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.18 to 4.17.19 ([#1248](https://github.com/open-amt-cloud-toolkit/rps/issues/1248)) (#3313b00)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.0 to 20.8.2 ([#1231](https://github.com/open-amt-cloud-toolkit/rps/issues/1231)) (#8927514)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.5.6 to 8.5.7 ([#1249](https://github.com/open-amt-cloud-toolkit/rps/issues/1249)) (#4da80e2)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.7.1 to 20.8.0 ([#1228](https://github.com/open-amt-cloud-toolkit/rps/issues/1228)) (#c0ca249)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.10.4 to 8.10.5 ([#1250](https://github.com/open-amt-cloud-toolkit/rps/issues/1250)) (#2c7c571)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.8.4 to 20.8.5 ([#1251](https://github.com/open-amt-cloud-toolkit/rps/issues/1251)) (#5011276)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.7.0 to 20.7.1 ([#1225](https://github.com/open-amt-cloud-toolkit/rps/issues/1225)) (#c1f091b)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.5.5 to 8.5.6 ([#1224](https://github.com/open-amt-cloud-toolkit/rps/issues/1224)) (#63d8e8b)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.6.5 to 20.7.0 ([#1223](https://github.com/open-amt-cloud-toolkit/rps/issues/1223)) (#757f6c8)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.5 to 1.3.6 ([#1217](https://github.com/open-amt-cloud-toolkit/rps/issues/1217)) (#7d00f2a)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.17 to 4.17.18 ([#1218](https://github.com/open-amt-cloud-toolkit/rps/issues/1218)) (#a261d37)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.6.3 to 20.6.5 ([#1219](https://github.com/open-amt-cloud-toolkit/rps/issues/1219)) (#34d503d)
- **deps-dev:** bump eslint from 8.49.0 to 8.50.0 ([#1220](https://github.com/open-amt-cloud-toolkit/rps/issues/1220)) (#61d9ff6)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.10.2 to 8.10.3 ([#1221](https://github.com/open-amt-cloud-toolkit/rps/issues/1221)) (#97ba0a3)
- **deps-dev:** bump sinon from 16.0.0 to 16.1.0 ([#1235](https://github.com/open-amt-cloud-toolkit/rps/issues/1235)) (#5a487c7)

### Feat

- save additional values to mps mongo db ([#1236](https://github.com/open-amt-cloud-toolkit/rps/issues/1236)) (#93aa324)

<a name="v2.16.4"></a>

## [v2.16.4] - 2023-09-22

### Fix

- allow same domain suffix across tenants ([#1214](https://github.com/open-amt-cloud-toolkit/rps/issues/1214)) (#ef9cd45)

<a name="v2.16.3"></a>

## [v2.16.3] - 2023-09-21

### Build

- **deps:** bump docker/login-action from 2.2.0 to 3.0.0 ([#1216](https://github.com/open-amt-cloud-toolkit/rps/issues/1216)) (#1f48849)
- **deps:** bump ws from 8.14.1 to 8.14.2 ([#1212](https://github.com/open-amt-cloud-toolkit/rps/issues/1212)) (#92fe904)
- **deps:** bump github/codeql-action from 2.21.7 to 2.21.8 ([#1211](https://github.com/open-amt-cloud-toolkit/rps/issues/1211)) (#6dcbd75)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.6.2 to 20.6.3 ([#1213](https://github.com/open-amt-cloud-toolkit/rps/issues/1213)) (#c6cd87e)

### Ci

- add release tag to docker image ([#1204](https://github.com/open-amt-cloud-toolkit/rps/issues/1204)) (#f6bb661)

### Fix

- **state-machine:** unconfigure continues on error for TLS deletions ([#1215](https://github.com/open-amt-cloud-toolkit/rps/issues/1215)) (#b68f168)

<a name="v2.16.2"></a>

## [v2.16.2] - 2023-09-18

### Build

- **deps:** bump aquasecurity/trivy-action ([#1186](https://github.com/open-amt-cloud-toolkit/rps/issues/1186)) (#412176a)
- **deps:** bump uuid from 9.0.0 to 9.0.1 ([#1201](https://github.com/open-amt-cloud-toolkit/rps/issues/1201)) (#6e26656)
- **deps:** bump docker/login-action from 2.2.0 to 3.0.0 ([#1203](https://github.com/open-amt-cloud-toolkit/rps/issues/1203)) (#8ce2e71)
- **deps:** bump github/codeql-action from 2.21.6 to 2.21.7 ([#1208](https://github.com/open-amt-cloud-toolkit/rps/issues/1208)) (#c855712)
- **deps:** bump actions/checkout from 3.5.3 to 3.6.0 ([#1178](https://github.com/open-amt-cloud-toolkit/rps/issues/1178)) (#ecc2f25)
- **deps:** bump github/codeql-action from 2.21.4 to 2.21.5 ([#1183](https://github.com/open-amt-cloud-toolkit/rps/issues/1183)) (#c02cc7b)
- **deps:** bump github/codeql-action from 2.21.5 to 2.21.6 ([#1206](https://github.com/open-amt-cloud-toolkit/rps/issues/1206)) (#c9b2513)
- **deps:** bump cycjimmy/semantic-release-action from 3.4.2 to 4.0.0 ([#1185](https://github.com/open-amt-cloud-toolkit/rps/issues/1185)) (#58eedfe)
- **deps:** bump mqtt from 5.0.4 to 5.0.5 ([#1196](https://github.com/open-amt-cloud-toolkit/rps/issues/1196)) (#e821c7d)
- **deps:** bump mqtt from 5.0.3 to 5.0.4 ([#1184](https://github.com/open-amt-cloud-toolkit/rps/issues/1184)) (#2caa4f3)
- **deps:** bump actions/checkout from 3.6.0 to 4.0.0 ([#1188](https://github.com/open-amt-cloud-toolkit/rps/issues/1188)) (#d346002)
- **deps:** bump ws from 8.14.0 to 8.14.1 ([#1199](https://github.com/open-amt-cloud-toolkit/rps/issues/1199)) (#cddad4f)
- **deps:** bump ws from 8.13.0 to 8.14.0 ([#1191](https://github.com/open-amt-cloud-toolkit/rps/issues/1191)) (#91a55e3)
- **deps:** bump actions/upload-artifact from 3.1.2 to 3.1.3 ([#1192](https://github.com/open-amt-cloud-toolkit/rps/issues/1192)) (#a79c3bb)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#1194](https://github.com/open-amt-cloud-toolkit/rps/issues/1194)) (#bd011d3)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.6.1 to 20.6.2 ([#1210](https://github.com/open-amt-cloud-toolkit/rps/issues/1210)) (#383f837)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.5.7 to 20.5.9 ([#1187](https://github.com/open-amt-cloud-toolkit/rps/issues/1187)) (#fbea7d9)
- **deps-dev:** bump eslint from 8.48.0 to 8.49.0 ([#1198](https://github.com/open-amt-cloud-toolkit/rps/issues/1198)) (#7ede6dc)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.4 to 1.3.5 ([#1197](https://github.com/open-amt-cloud-toolkit/rps/issues/1197)) (#41730f5)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.5.9 to 20.6.0 ([#1195](https://github.com/open-amt-cloud-toolkit/rps/issues/1195)) (#f75cb1c)
- **deps-dev:** bump sinon from 15.2.0 to 16.0.0 ([#1205](https://github.com/open-amt-cloud-toolkit/rps/issues/1205)) (#d5e295f)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.6.0 to 20.6.1 ([#1209](https://github.com/open-amt-cloud-toolkit/rps/issues/1209)) (#2b24452)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.5.2 to 20.5.7 ([#1181](https://github.com/open-amt-cloud-toolkit/rps/issues/1181)) (#3195c03)
- **deps-dev:** bump eslint from 8.47.0 to 8.48.0 ([#1180](https://github.com/open-amt-cloud-toolkit/rps/issues/1180)) (#36af08d)

### Ci

- update plugins for semantic release ([#1193](https://github.com/open-amt-cloud-toolkit/rps/issues/1193)) (#e4786c4)

### Docs

- update badges (#5113e8f)

### Fix

- adds shouldRetry guards ([#1207](https://github.com/open-amt-cloud-toolkit/rps/issues/1207)) (#f17d28a)

<a name="2.16.1"></a>

## [2.16.1] - 2023-08-25

### Build

- update version in package.json and changelog (#0557133)
- **deps:** bump fsevents from 2.3.2 to 2.3.3 ([#1172](https://github.com/open-amt-cloud-toolkit/rps/issues/1172)) (#9675983)
- **deps:** bump github/codeql-action from 2.21.3 to 2.21.4 ([#1160](https://github.com/open-amt-cloud-toolkit/rps/issues/1160)) (#77121a4)
- **deps:** bump actions/setup-node from 3.8.0 to 3.8.1 ([#1167](https://github.com/open-amt-cloud-toolkit/rps/issues/1167)) (#cd63d07)
- **deps:** bump mqtt from 5.0.2 to 5.0.3 ([#1162](https://github.com/open-amt-cloud-toolkit/rps/issues/1162)) (#9aae95f)
- **deps:** bump pg from 8.11.2 to 8.11.3 ([#1163](https://github.com/open-amt-cloud-toolkit/rps/issues/1163)) (#d66b4dd)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.5.0 to 20.5.1 ([#1169](https://github.com/open-amt-cloud-toolkit/rps/issues/1169)) (#dad95e6)
- **deps-dev:** bump eslint-plugin-import from 2.28.0 to 2.28.1 ([#1170](https://github.com/open-amt-cloud-toolkit/rps/issues/1170)) (#c42b0b1)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.5.1 to 20.5.2 ([#1173](https://github.com/open-amt-cloud-toolkit/rps/issues/1173)) (#e3116c5)

### Fix

- blocks AMT 11.12 system activation if build number < 3000 ([#1176](https://github.com/open-amt-cloud-toolkit/rps/issues/1176)) (#a3e527b)

### Refactor

- remove double promises (#5470787)

<a name="2.16.0"></a>

## [2.16.0] - 2023-08-14

### Build

- update version in package.json and changelog (#1ae85df)
- update docker image dependencies (#926337f)
- **deps:** bump pg from 8.11.1 to 8.11.2 (#748325d)
- **deps:** bump aquasecurity/trivy-action (#be48d20)
- **deps:** bump danhellem/github-actions-issue-to-work-item (#2c787ec)
- **deps:** bump actions/add-to-project from 0.3.0 to 0.5.0 (#194953a)
- **deps:** bump github/codeql-action from 2.1.27 to 2.21.2 (#bdb9111)
- **deps:** bump github/codeql-action from 2.21.2 to 2.21.3 ([#1153](https://github.com/open-amt-cloud-toolkit/rps/issues/1153)) (#c34be15)
- **deps:** bump alpine from `82d1e9d` to `7144f7b` ([#1146](https://github.com/open-amt-cloud-toolkit/rps/issues/1146)) (#93562db)
- **deps:** bump mqtt from 4.3.7 to 5.0.2 ([#1139](https://github.com/open-amt-cloud-toolkit/rps/issues/1139)) (#761ee6d)
- **deps:** bump actions/checkout from 3.1.0 to 3.5.3 (#7f0740f)
- **deps:** bump codecov/codecov-action from 3.1.3 to 3.1.4 (#5879ddb)
- **deps:** bump actions/setup-node from 3.7.0 to 3.8.0 ([#1156](https://github.com/open-amt-cloud-toolkit/rps/issues/1156)) (#a40ecb9)
- **deps:** bump ossf/scorecard-action from 2.0.6 to 2.2.0 (#8bbc3d2)
- **deps:** bump actions/setup-node from 1.4.6 to 3.7.0 (#a46352c)
- **deps:** bump docker/login-action from 1.6.0 to 2.2.0 (#9295220)
- **deps:** bump wagoid/commitlint-github-action from 4.1.15 to 5.4.3 (#aaf7325)
- **deps:** bump step-security/harden-runner from 2.5.0 to 2.5.1 ([#1154](https://github.com/open-amt-cloud-toolkit/rps/issues/1154)) (#509771a)
- **deps:** bump actions/upload-artifact from 2.3.1 to 3.1.2 (#ef5bba1)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.7 to 20.4.8 ([#1143](https://github.com/open-amt-cloud-toolkit/rps/issues/1143)) (#f7c7b3f)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.8 to 20.4.9 ([#1152](https://github.com/open-amt-cloud-toolkit/rps/issues/1152)) (#0935860)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.5 to 20.4.6 (#5a3d25e)
- **deps-dev:** bump eslint from 8.46.0 to 8.47.0 ([#1158](https://github.com/open-amt-cloud-toolkit/rps/issues/1158)) (#7f7cab3)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.9 to 20.5.0 ([#1157](https://github.com/open-amt-cloud-toolkit/rps/issues/1157)) (#79af92b)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.6 to 20.4.7 (#ec8a006)

### Ci

- add trivy upload scan always (#a4682ad)
- [StepSecurity] Apply security best practices (#d7a8b3f)
- continue on error of codeql analysis report steps (#1b9f6e4)
- publish trivy results to github (#6f15906)
- add codeql report (#e27d302)

### Feat

- support for sha1 hash added via mebx ([#1155](https://github.com/open-amt-cloud-toolkit/rps/issues/1155)) (#b630e11)

<a name="2.15.0"></a>

## [2.15.0] - 2023-08-02

### Build

- update v2.15.0 in package.json and changelog (#5612084)

### Feat

- add consul config support ([#1081](https://github.com/open-amt-cloud-toolkit/rps/issues/1081)) (#d39edab)

<a name="2.14.0"></a>

## [2.14.0] - 2023-07-31

### Build

- update version in package.json and changelog (#ffdd72f)
- bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages to 5.5.0 ([#1110](https://github.com/open-amt-cloud-toolkit/rps/issues/1110)) (#830d485)
- **deps:** bump semver from 5.7.1 to 5.7.2 ([#1090](https://github.com/open-amt-cloud-toolkit/rps/issues/1090)) (#b28a18f)
- **deps:** bump winston from 3.9.0 to 3.10.0 ([#1092](https://github.com/open-amt-cloud-toolkit/rps/issues/1092)) (#ae3a23b)
- **deps:** bump xml2js from 0.6.0 to 0.6.2 ([#1111](https://github.com/open-amt-cloud-toolkit/rps/issues/1111)) (#55abab4)
- **deps:** bump xstate from 4.38.0 to 4.38.1 ([#1095](https://github.com/open-amt-cloud-toolkit/rps/issues/1095)) (#b2163ab)
- **deps:** bump xstate from 4.38.1 to 4.38.2 ([#1114](https://github.com/open-amt-cloud-toolkit/rps/issues/1114)) (#191ef0b)
- **deps:** bump tough-cookie from 4.1.2 to 4.1.3 ([#1088](https://github.com/open-amt-cloud-toolkit/rps/issues/1088)) (#87c24d2)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.1 to 20.4.2 ([#1097](https://github.com/open-amt-cloud-toolkit/rps/issues/1097)) (#271b224)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.2 to 20.4.4 ([#1107](https://github.com/open-amt-cloud-toolkit/rps/issues/1107)) (#4e12dbc)
- **deps-dev:** bump eslint from 8.44.0 to 8.45.0 ([#1101](https://github.com/open-amt-cloud-toolkit/rps/issues/1101)) (#067bc01)
- **deps-dev:** bump eslint-config-standard-with-typescript ([#1100](https://github.com/open-amt-cloud-toolkit/rps/issues/1100)) (#a39b4d8)
- **deps-dev:** bump word-wrap from 1.2.3 to 1.2.4 ([#1104](https://github.com/open-amt-cloud-toolkit/rps/issues/1104)) (#792c961)
- **deps-dev:** bump eslint-config-standard-with-typescript ([#1106](https://github.com/open-amt-cloud-toolkit/rps/issues/1106)) (#1df810a)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.2 to 1.3.3 ([#1096](https://github.com/open-amt-cloud-toolkit/rps/issues/1096)) (#c450beb)
- **deps-dev:** bump eslint-config-standard-with-typescript ([#1099](https://github.com/open-amt-cloud-toolkit/rps/issues/1099)) (#2c9e668)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.4.4 to 20.4.5 ([#1113](https://github.com/open-amt-cloud-toolkit/rps/issues/1113)) (#980cab5)
- **deps-dev:** bump eslint-plugin-import from 2.27.5 to 2.28.0 ([#1117](https://github.com/open-amt-cloud-toolkit/rps/issues/1117)) (#7fc593f)
- **deps-dev:** bump nodemon from 2.0.22 to 3.0.1 ([#1091](https://github.com/open-amt-cloud-toolkit/rps/issues/1091)) (#580871c)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.61.0 to 5.62.0 ([#1094](https://github.com/open-amt-cloud-toolkit/rps/issues/1094)) (#6a02921)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.3 to 1.3.4 ([#1116](https://github.com/open-amt-cloud-toolkit/rps/issues/1116)) (#af2a2a9)
- **deps-dev:** bump eslint from 8.43.0 to 8.44.0 ([#1084](https://github.com/open-amt-cloud-toolkit/rps/issues/1084)) (#bfa30bc)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1085](https://github.com/open-amt-cloud-toolkit/rps/issues/1085)) (#4fe2462)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.60.1 to 5.61.0 ([#1086](https://github.com/open-amt-cloud-toolkit/rps/issues/1086)) (#14d4637)
- **deps-dev:** bump eslint from 8.45.0 to 8.46.0 ([#1118](https://github.com/open-amt-cloud-toolkit/rps/issues/1118)) (#dc815c0)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.3.2 to 20.4.1 ([#1089](https://github.com/open-amt-cloud-toolkit/rps/issues/1089)) (#f0addde)

### Feat

- adds capability to upgrade to admin control mode ([#1098](https://github.com/open-amt-cloud-toolkit/rps/issues/1098)) (#7a409bd)

<a name="2.13.0"></a>

## [2.13.0] - 2023-06-30

### Build

- update version in package.json and changelog (#e1cd47d)
- update vault for docker compose ([#1077](https://github.com/open-amt-cloud-toolkit/rps/issues/1077)) (#7462e8b)
- **deps:** bump xstate from 4.37.2 to 4.38.0 ([#1071](https://github.com/open-amt-cloud-toolkit/rps/issues/1071)) (#86915d7)
- **deps:** bump pg from 8.11.0 to 8.11.1 ([#1074](https://github.com/open-amt-cloud-toolkit/rps/issues/1074)) (#bb5c777)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.60.0 to 5.60.1 ([#1073](https://github.com/open-amt-cloud-toolkit/rps/issues/1073)) (#a39fbde)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1075](https://github.com/open-amt-cloud-toolkit/rps/issues/1075)) (#77c0050)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.3.1 to 20.3.2 ([#1076](https://github.com/open-amt-cloud-toolkit/rps/issues/1076)) (#b88f8ae)
- **deps-dev:** bump eslint-config-standard-with-typescript ([#1079](https://github.com/open-amt-cloud-toolkit/rps/issues/1079)) (#aedfb24)

### Feat

- adds MSCHAPv2 configuration for wired and wireless ([#1070](https://github.com/open-amt-cloud-toolkit/rps/issues/1070)) (#3fd7865)

### Fix

- upated network status message ([#1080](https://github.com/open-amt-cloud-toolkit/rps/issues/1080)) (#972293b)

<a name="2.12.1"></a>

## [2.12.1] - 2023-06-22

### Build

- updates package.json and changelog to v2.12.1 (#d682829)
- **deps:** remove dot-object package ([#1034](https://github.com/open-amt-cloud-toolkit/rps/issues/1034)) (#4e78cae)
- **deps-dev:** bump eslint from 8.42.0 to 8.43.0 ([#1062](https://github.com/open-amt-cloud-toolkit/rps/issues/1062)) (#406d492)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.11 to 5.60.0 ([#1063](https://github.com/open-amt-cloud-toolkit/rps/issues/1063)) (#e2ee624)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1064](https://github.com/open-amt-cloud-toolkit/rps/issues/1064)) (#6a0aea4)
- **deps-dev:** bump sinon from 15.1.2 to 15.2.0 ([#1065](https://github.com/open-amt-cloud-toolkit/rps/issues/1065)) (#83f7655)

### Ci

- add trivy container scan, remove trivy code scan ([#1018](https://github.com/open-amt-cloud-toolkit/rps/issues/1018)) (#b77677e)
- remove nodejs 14 from build (#b747968)

### Fix

- ensure req.tenantId is defaulted to blank (#30a5259)

### Refactor

- simplify friendly name ([#1066](https://github.com/open-amt-cloud-toolkit/rps/issues/1066)) (#073fb55)

<a name="2.12.0"></a>

## [2.12.0] - 2023-06-16

### Build

- update version and changelog to v2.12.0 (#3a72cf5)
- **deps-dev:** bump sinon from 15.1.0 to 15.1.2 ([#1055](https://github.com/open-amt-cloud-toolkit/rps/issues/1055)) (#7ddf936)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.9 to 5.59.11 ([#1056](https://github.com/open-amt-cloud-toolkit/rps/issues/1056)) (#2fe4656)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.3.0 to 20.3.1 ([#1057](https://github.com/open-amt-cloud-toolkit/rps/issues/1057)) (#ce7bdde)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1058](https://github.com/open-amt-cloud-toolkit/rps/issues/1058)) (#b9469e8)

### Ci

- add git to publish package.json version ([#1060](https://github.com/open-amt-cloud-toolkit/rps/issues/1060)) (#6d93ace)

### Feat

- support device friendly name ([#1059](https://github.com/open-amt-cloud-toolkit/rps/issues/1059)) (#91376f0)

<a name="2.11.1"></a>

## [2.11.1] - 2023-06-12

### Build

- update version and changelog to v2.11.1 (#5c84091)
- updated semantic release (#719fd83)
- updated semantic release ([#1035](https://github.com/open-amt-cloud-toolkit/rps/issues/1035)) (#12f90cf)
- updated semantic release ([#1030](https://github.com/open-amt-cloud-toolkit/rps/issues/1030)) (#a8c1574)
- **deps:** bump xml2js from 0.5.0 to 0.6.0 ([#1037](https://github.com/open-amt-cloud-toolkit/rps/issues/1037)) (#730ec8a)
- **deps:** bump winston from 3.8.2 to 3.9.0 (#b670d30)
- **deps-dev:** bump eslint-config-standard-with-typescript ([#1044](https://github.com/open-amt-cloud-toolkit/rps/issues/1044)) (#9d27c4c)
- **deps-dev:** bump eslint-config-standard from 17.0.0 to 17.1.0 ([#1043](https://github.com/open-amt-cloud-toolkit/rps/issues/1043)) (#280cc0e)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.2.4 to 20.2.5 (#d52fb1e)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.8 to 5.59.9 ([#1048](https://github.com/open-amt-cloud-toolkit/rps/issues/1048)) (#3f2c3c9)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.7 to 5.59.8 (#d8c23ce)
- **deps-dev:** bump eslint from 8.41.0 to 8.42.0 ([#1045](https://github.com/open-amt-cloud-toolkit/rps/issues/1045)) (#5b2fea6)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.2.3 to 20.2.4 ([#1036](https://github.com/open-amt-cloud-toolkit/rps/issues/1036)) (#4e56cd4)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.10.1 to 8.10.2 ([#1047](https://github.com/open-amt-cloud-toolkit/rps/issues/1047)) (#3ee66fd)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1046](https://github.com/open-amt-cloud-toolkit/rps/issues/1046)) (#244378f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#c7c6180)

### Fix

- continue to add the wifi profiles excluding unsupported profiles ([#1015](https://github.com/open-amt-cloud-toolkit/rps/issues/1015)) (#286aa43)
- **state-machine:** update tls config for AMT 16.1+ (#a29b829)

### Refactor

- **maintenance:** several changes in stateMachines/maintenace ([#1003](https://github.com/open-amt-cloud-toolkit/rps/issues/1003)) (#71606db)

<a name="2.11.0"></a>

## [2.11.0] - 2023-05-23

### Build

- update package.json to v2.10.0 (#d0df5c1)
- automated versioning and publishing ([#1029](https://github.com/open-amt-cloud-toolkit/rps/issues/1029)) (#2f43336)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#a0a18dd)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#990e97a)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#b93afb9)
- **deps:** bump pg from 8.10.0 to 8.11.0 (#3396376)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.2.1 to 20.2.3 ([#1024](https://github.com/open-amt-cloud-toolkit/rps/issues/1024)) (#d519c80)
- **deps-dev:** bump sinon from 15.0.4 to 15.1.0 (#e9cca26)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.2.0 to 20.2.1 (#08aaea4)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.1.7 to 20.2.0 (#c39e398)
- **deps-dev:** bump eslint from 8.40.0 to 8.41.0 ([#1025](https://github.com/open-amt-cloud-toolkit/rps/issues/1025)) (#01e2445)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.1.5 to 20.1.7 (#d07f28f)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.1.4 to 20.1.5 (#2bd176c)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.6.6 to 8.10.1 ([#1028](https://github.com/open-amt-cloud-toolkit/rps/issues/1028)) (#d813dae)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.5 to 5.59.6 (#88b0279)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#74b6650)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.1.3 to 20.1.4 ([#1007](https://github.com/open-amt-cloud-toolkit/rps/issues/1007)) (#1ca6a68)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.1.2 to 20.1.3 (#96d078e)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.1.1 to 20.1.2 ([#1004](https://github.com/open-amt-cloud-toolkit/rps/issues/1004)) (#80f0277)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.6 to 5.59.7 ([#1027](https://github.com/open-amt-cloud-toolkit/rps/issues/1027)) (#7a81bd8)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.1.0 to 20.1.1 (#eb3a270)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#694f493)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.2 to 5.59.5 ([#1002](https://github.com/open-amt-cloud-toolkit/rps/issues/1002)) (#5b0dd8b)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#1026](https://github.com/open-amt-cloud-toolkit/rps/issues/1026)) (#aca171e)
- **deps-dev:** bump [@types](https://github.com/types)/node from 20.0.0 to 20.1.0 (#234d0b9)
- **deps-dev:** bump eslint from 8.39.0 to 8.40.0 (#68b9917)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.25 to 20.0.0 (#95be802)

### Ci

- add trivy scan to PR checks (#12b273e)

### Feat

- add/expose ipSyncEnabled in amt profile for wired interface ([#1012](https://github.com/open-amt-cloud-toolkit/rps/issues/1012)) (#314632a)

### Refactor

- **state-machine:** replace deprecated send with sendTo (#1e4bb20)

<a name="2.10.0"></a>

## [2.10.0] - 2023-05-04

### Build

- update package.json to v2.10.0 (#e81a8e6)
- **deps:** bump express-validator from 6.15.0 to 7.0.1 ([#967](https://github.com/open-amt-cloud-toolkit/rps/issues/967)) (#23bfcf7)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#86aa0fd)
- **deps:** bump xml2js from 0.4.23 to 0.5.0 (#d41dbd9)
- **deps:** bump xstate from 4.37.1 to 4.37.2 ([#986](https://github.com/open-amt-cloud-toolkit/rps/issues/986)) (#b334b9a)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#983](https://github.com/open-amt-cloud-toolkit/rps/issues/983)) (#cbfcd5c)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.23 to 16.18.24 ([#976](https://github.com/open-amt-cloud-toolkit/rps/issues/976)) (#48ce3a7)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.0 to 5.59.1 ([#981](https://github.com/open-amt-cloud-toolkit/rps/issues/981)) (#a4d1a29)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#982](https://github.com/open-amt-cloud-toolkit/rps/issues/982)) (#407f8e9)
- **deps-dev:** bump eslint from 8.38.0 to 8.39.0 ([#980](https://github.com/open-amt-cloud-toolkit/rps/issues/980)) (#b9340bf)
- **deps-dev:** bump sinon from 15.0.3 to 15.0.4 ([#979](https://github.com/open-amt-cloud-toolkit/rps/issues/979)) (#d94a0b9)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.24 to 16.18.25 ([#984](https://github.com/open-amt-cloud-toolkit/rps/issues/984)) (#cb0304c)
- **deps-dev:** bump jest-junit from 15.0.0 to 16.0.0 ([#968](https://github.com/open-amt-cloud-toolkit/rps/issues/968)) (#562078f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.58.0 to 5.59.0 ([#970](https://github.com/open-amt-cloud-toolkit/rps/issues/970)) (#74fd2d8)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#971](https://github.com/open-amt-cloud-toolkit/rps/issues/971)) (#90debe8)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.59.1 to 5.59.2 ([#990](https://github.com/open-amt-cloud-toolkit/rps/issues/990)) (#70d71ef)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.57.1 to 5.58.0 (#dd5c1f3)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#0023c4f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#989](https://github.com/open-amt-cloud-toolkit/rps/issues/989)) (#693658e)
- **deps-dev:** bump eslint from 8.37.0 to 8.38.0 (#0ed0081)
- **docker:** ensure healthcheck remains in same location ([#965](https://github.com/open-amt-cloud-toolkit/rps/issues/965)) (#11b2ec4)
- **docker:** reduce docker image size and reduce vulnerability surface area (#1fac691)

### Ci

- break out codeql report into separate workflow (#113336e)
- add report of codeql ([#898](https://github.com/open-amt-cloud-toolkit/rps/issues/898)) (#8dbb72f)
- **deps:** bump codecov to v3.1.3 (#a5ed6cb)

### Feat

- implemented configuration of 8021x wireless profiles on AMT ([#985](https://github.com/open-amt-cloud-toolkit/rps/issues/985)) (#f4693a2)
- implement wireless 8021x APIs ([#950](https://github.com/open-amt-cloud-toolkit/rps/issues/950)) (#cf9f402)
- **maintenance:** add -f (force) flag ([#977](https://github.com/open-amt-cloud-toolkit/rps/issues/977)) (#054604d)

### Fix

- multitenancy and deactivation ([#987](https://github.com/open-amt-cloud-toolkit/rps/issues/987)) (#ca2eea6)
- handle multitenancy for profiles with wifi ([#988](https://github.com/open-amt-cloud-toolkit/rps/issues/988)) (#dd451a3)
- not saving passphrase in vault ([#972](https://github.com/open-amt-cloud-toolkit/rps/issues/972)) (#091de69)
- added timer on ea response calls ([#966](https://github.com/open-amt-cloud-toolkit/rps/issues/966)) (#61fd283)
- address hyphen in passwordValidation to be correct (#a3849d1)
- **db:** ieee8021x foreign key violoation message ([#975](https://github.com/open-amt-cloud-toolkit/rps/issues/975)) (#74769c9)

### Refactor

- network configuration state machine ([#956](https://github.com/open-amt-cloud-toolkit/rps/issues/956)) (#d479cd4)
- configurable delays and timeouts primarily for state machines ([#942](https://github.com/open-amt-cloud-toolkit/rps/issues/942)) (#788043b)

<a name="2.9.0"></a>

## [2.9.0] - 2023-04-05

### Build

- updated Node to 18 ([#888](https://github.com/open-amt-cloud-toolkit/rps/issues/888)) (#167cd01)
- update package.json to v2.9.0 (#49433c1)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#928](https://github.com/open-amt-cloud-toolkit/rps/issues/928)) (#fcb3295)
- **deps:** bump express-validator from 6.14.3 to 6.15.0 ([#891](https://github.com/open-amt-cloud-toolkit/rps/issues/891)) (#3ff6d46)
- **deps:** bump body-parser from 1.20.1 to 1.20.2 (#7186140)
- **deps:** bump ws from 8.12.0 to 8.12.1 ([#885](https://github.com/open-amt-cloud-toolkit/rps/issues/885)) (#169988c)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#892](https://github.com/open-amt-cloud-toolkit/rps/issues/892)) (#fb4c4cc)
- **deps:** bump exponential-backoff from 3.1.0 to 3.1.1 (#d8e8ad8)
- **deps:** bump xstate from 4.36.0 to 4.37.0 (#4bf3959)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#939](https://github.com/open-amt-cloud-toolkit/rps/issues/939)) (#e33121b)
- **deps:** bump pg from 8.9.0 to 8.10.0 ([#911](https://github.com/open-amt-cloud-toolkit/rps/issues/911)) (#6c93a50)
- **deps:** bump ws from 8.12.1 to 8.13.0 ([#918](https://github.com/open-amt-cloud-toolkit/rps/issues/918)) (#139d515)
- **deps:** bump xstate from 4.37.0 to 4.37.1 ([#934](https://github.com/open-amt-cloud-toolkit/rps/issues/934)) (#ceee7ef)
- **deps-dev:** bump eslint from 8.36.0 to 8.37.0 ([#943](https://github.com/open-amt-cloud-toolkit/rps/issues/943)) (#11e46e4)
- **deps-dev:** bump nodemon from 2.0.21 to 2.0.22 (#ae02355)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.55.0 to 5.56.0 ([#925](https://github.com/open-amt-cloud-toolkit/rps/issues/925)) (#91afd0f)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.16 to 16.18.18 ([#926](https://github.com/open-amt-cloud-toolkit/rps/issues/926)) (#715a272)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#927](https://github.com/open-amt-cloud-toolkit/rps/issues/927)) (#60f04af)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.18 to 16.18.19 ([#935](https://github.com/open-amt-cloud-toolkit/rps/issues/935)) (#010fc59)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#226f46e)
- **deps-dev:** bump eslint-config-standard-with-typescript (#72e99fb)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.54.1 to 5.55.0 (#5d1ead2)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.14 to 16.18.16 ([#922](https://github.com/open-amt-cloud-toolkit/rps/issues/922)) (#49e8f47)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.19 to 16.18.21 ([#938](https://github.com/open-amt-cloud-toolkit/rps/issues/938)) (#af9a810)
- **deps-dev:** bump sinon from 15.0.1 to 15.0.2 ([#919](https://github.com/open-amt-cloud-toolkit/rps/issues/919)) (#0d6d4ce)
- **deps-dev:** bump eslint from 8.35.0 to 8.36.0 ([#917](https://github.com/open-amt-cloud-toolkit/rps/issues/917)) (#07b3108)
- **deps-dev:** bump sinon from 15.0.2 to 15.0.3 ([#937](https://github.com/open-amt-cloud-toolkit/rps/issues/937)) (#5e10625)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#912](https://github.com/open-amt-cloud-toolkit/rps/issues/912)) (#7ec7c53)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.54.0 to 5.54.1 ([#913](https://github.com/open-amt-cloud-toolkit/rps/issues/913)) (#13af38b)
- **deps-dev:** bump nodemon from 2.0.20 to 2.0.21 (#03f7906)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#2d5e73d)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.13 to 16.18.14 ([#906](https://github.com/open-amt-cloud-toolkit/rps/issues/906)) (#219a034)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#941](https://github.com/open-amt-cloud-toolkit/rps/issues/941)) (#5ed8bf0)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.12 to 16.18.13 (#6f3afb1)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.53.0 to 5.54.0 (#3bbca73)
- **deps-dev:** bump eslint from 8.34.0 to 8.35.0 (#1db7608)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.51.0 to 5.52.0 ([#887](https://github.com/open-amt-cloud-toolkit/rps/issues/887)) (#87541bd)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.52.0 to 5.53.0 (#15ac714)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#ee94c32)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.21 to 16.18.22 ([#944](https://github.com/open-amt-cloud-toolkit/rps/issues/944)) (#5010965)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.22 to 16.18.23 ([#946](https://github.com/open-amt-cloud-toolkit/rps/issues/946)) (#38c6879)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.56.0 to 5.57.0 ([#940](https://github.com/open-amt-cloud-toolkit/rps/issues/940)) (#a0b1e76)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.57.0 to 5.57.1 (#fecda77)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#949](https://github.com/open-amt-cloud-toolkit/rps/issues/949)) (#e7cf595)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#886](https://github.com/open-amt-cloud-toolkit/rps/issues/886)) (#f667d10)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.1 to 1.3.2 ([#947](https://github.com/open-amt-cloud-toolkit/rps/issues/947)) (#505ffb5)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.15 to 4.17.16 ([#862](https://github.com/open-amt-cloud-toolkit/rps/issues/862)) (#792de13)

### Docs

- add discord info ([#907](https://github.com/open-amt-cloud-toolkit/rps/issues/907)) (#5b1fbfc)

### Feat

- 802.1x wired network configuration ([#936](https://github.com/open-amt-cloud-toolkit/rps/issues/936)) (#1952c69)

### Fix

- handle missing AMT activation response ([#929](https://github.com/open-amt-cloud-toolkit/rps/issues/929)) (#5e82295)
- updated error message on auth failure ([#933](https://github.com/open-amt-cloud-toolkit/rps/issues/933)) (#d6e09dc)
- exclude test.js files from custom middleware (#ba6afd7)
- required version for wirless patch ([#914](https://github.com/open-amt-cloud-toolkit/rps/issues/914)) (#70ff74f)
- CIRA static password being saved to DB ([#909](https://github.com/open-amt-cloud-toolkit/rps/issues/909)) (#6a03292)

### Refactor

- updated ips interface instead amt for 8021x unconfig ([#951](https://github.com/open-amt-cloud-toolkit/rps/issues/951)) (#dc2444f)
- check cira config name for special characters ([#904](https://github.com/open-amt-cloud-toolkit/rps/issues/904)) (#3ce906a)
- **state-machine:** add retry logic to TLS (#661814b)

### Revert

- cira config name for special characters ([#952](https://github.com/open-amt-cloud-toolkit/rps/issues/952)) (#8dbb75a)

### Test

- use fake timers and clean up (#1d1f794)
- removed hardcoded versions from rest api tests ([#902](https://github.com/open-amt-cloud-toolkit/rps/issues/902)) (#f37f4c9)

<a name="2.8.0"></a>

## [2.8.0] - 2023-02-16

### Build

- update package.json to v2.7.0 (#43480db)
- **deps:** bump xstate from 4.35.2 to 4.35.3 (#3e0b1f9)
- **deps:** bump minimist from 1.2.7 to 1.2.8 ([#879](https://github.com/open-amt-cloud-toolkit/rps/issues/879)) (#9ef8895)
- **deps:** bump got from 11.8.5 to 11.8.6 (#b9bfe26)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#2c341c2)
- **deps:** bump http-cache-semantics from 4.1.0 to 4.1.1 ([#874](https://github.com/open-amt-cloud-toolkit/rps/issues/874)) (#1302212)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#9c5ed8c)
- **deps:** bump xstate from 4.35.0 to 4.35.1 (#29527f7)
- **deps:** bump json5 from 1.0.1 to 1.0.2 (#664de20)
- **deps:** update wsman-messages to 5.0.0 (#d8b35f6)
- **deps:** bump xstate from 4.35.4 to 4.36.0 ([#883](https://github.com/open-amt-cloud-toolkit/rps/issues/883)) (#13735ae)
- **deps:** bump xstate from 4.35.3 to 4.35.4 (#d16a715)
- **deps:** bump express-validator from 6.14.2 to 6.14.3 (#7b5b6b6)
- **deps:** bump pg from 8.8.0 to 8.9.0 (#00528a8)
- **deps:** bump xstate from 4.34.0 to 4.35.0 (#4e36d97)
- **deps-dev:** bump eslint from 8.32.0 to 8.33.0 (#863cea8)
- **deps-dev:** bump eslint-config-standard-with-typescript ([#865](https://github.com/open-amt-cloud-toolkit/rps/issues/865)) (#b6464fd)
- **deps-dev:** bump eslint-config-standard-with-typescript (#a151cbc)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.48.2 to 5.49.0 (#1212d42)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#43fc863)
- **deps-dev:** bump typescript from 4.9.4 to 4.9.5 ([#872](https://github.com/open-amt-cloud-toolkit/rps/issues/872)) (#92a9d3e)
- **deps-dev:** bump eslint-config-standard-with-typescript (#dd040c9)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.48.1 to 5.48.2 (#ef273e2)
- **deps-dev:** bump eslint from 8.31.0 to 8.32.0 (#3200fd6)
- **deps-dev:** bump eslint-plugin-import from 2.26.0 to 2.27.5 (#a551acd)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#2001d14)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.5.3 to 8.5.4 (#c96955a)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.49.0 to 5.50.0 (#1f92720)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.6.5 to 8.6.6 (#e35aff7)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.9 to 16.18.11 (#27e4f5e)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.11 to 16.18.12 ([#875](https://github.com/open-amt-cloud-toolkit/rps/issues/875)) (#22029eb)
- **deps-dev:** bump sinon from 15.0.0 to 15.0.1 (#c66de04)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 5.50.0 to 5.51.0 ([#878](https://github.com/open-amt-cloud-toolkit/rps/issues/878)) (#1d0a035)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.14 to 4.17.15 (#f80217d)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.8 to 16.18.9 (#0459b8b)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#877](https://github.com/open-amt-cloud-toolkit/rps/issues/877)) (#dd8a32b)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.4 to 16.18.8 (#f44dad5)
- **deps-dev:** bump eslint from 8.33.0 to 8.34.0 ([#880](https://github.com/open-amt-cloud-toolkit/rps/issues/880)) (#82ac4e6)
- **deps-dev:** bump typescript from 4.9.3 to 4.9.4 (#6ab3a34)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#2c24c19)

### Ci

- fixed changelog build (#12b28cf)
- add ossf action (#000544f)

### Docs

- add ossf badge to readme (#b60db2a)

### Feat

- **activation:** add TLS CA Cert generation with MSFT CA ([#816](https://github.com/open-amt-cloud-toolkit/rps/issues/816)) (#535485e)
- **api:** adds multitenancy support ([#795](https://github.com/open-amt-cloud-toolkit/rps/issues/795)) (#dfbdadb)
- **api:** add support for custom middleware (#5d3d135)

### Fix

- activation status message output ([#881](https://github.com/open-amt-cloud-toolkit/rps/issues/881)) (#3add4a6)
- handle unepxected parse errors with retry invokeWsmanCall ([#841](https://github.com/open-amt-cloud-toolkit/rps/issues/841)) (#f68a401)
- eslint issues (#da0e55c)
- if MPS isn't available, RPS should not error when attempting to add/remove devices from MPS ([#828](https://github.com/open-amt-cloud-toolkit/rps/issues/828)) (#8996080)
- enhance API validation ([#820](https://github.com/open-amt-cloud-toolkit/rps/issues/820)) (#5867346)
- Adding a device which is already activated in ACM fails (#c4456d4)
- **health:** fix vault health check failure when in HA mode (#86971a7)

### Refactor

- align interface structure to MPS (#9c8dc7a)
- align environment usage to match MPS (#69c1f2f)
- upgrade lint dependencies and add recommended rules (#2d1e601)
- upgrade lint dependencies and add recommended rules (#ecc7f53)

### Revert

- upgrade lint dependencies and add recommended rules (#8539f32)

### Test

- modify unit test (#c56c29e)

<a name="2.7.0"></a>

## [2.7.0] - 2022-12-08

### Build

- update package.json to v2.7.0 (#d581d4e)
- **deps:** Bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages from 3.0.4 to 3.0.5 (#33ca0da)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.18.3 to 16.18.4 (#bf9d292)
- **deps-dev:** bump sinon from 14.0.2 to 15.0.0 ([#799](https://github.com/open-amt-cloud-toolkit/rps/issues/799)) (#c5d24f7)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.3.0 to 1.3.1 (#7599992)
- **deps-dev:** bump jest-junit from 14.0.1 to 15.0.0 (#18e1b78)
- **deps-dev:** bump typescript from 4.8.4 to 4.9.3 (#6f82bf1)
- **deps-dev:** bump sinon from 14.0.1 to 14.0.2 (#828ec60)

### Ci

- update ci semantic check (#4dba25e)
- changes type from "Bug" to "User Story" (#a861276)
- add projects sync to rps (#1c4cd5a)
- **azureBoardsSync:** remove github personal access token (#753fa42)
- **azureBoardsSync:** change wit to "Product Backlog Item" (#6aafb55)
- **lint:** add header checks (#b7a849f)

### Feat

- **health:** add waits for db and vault to be available to respond ([#800](https://github.com/open-amt-cloud-toolkit/rps/issues/800)) (#33561f9)
- **maintenance:** maintenance sync hostname information (#5a8a964)

### Fix

- **auth:** handle qop="auth-int, auth" header (#8535bf0)
- **factory:** db singleton was not actually added missing unit test for vault factory (#1ee838d)
- **profiles:** self-signed cert for tls profile update ([#754](https://github.com/open-amt-cloud-toolkit/rps/issues/754)) (#8544500)

### Refactor

- startup promises are no longer ignored with void (#63d289d)
  <a name="2.6.0"></a>

## [2.6.0] - 2022-11-07

### Build

- **deps:** bump minimist from 1.2.6 to 1.2.7 (#74017d9)
- **deps:** bump ws from 8.10.0 to 8.11.0 (#4bee7eb)
- **deps:** bump express from 4.18.1 to 4.18.2 (#b679873)
- **deps:** bump ws from 8.9.0 to 8.10.0 (#b0c5edd)
- **deps:** bump xstate from 4.33.6 to 4.34.0 (#48375da)
- **deps:** bump ws from 8.8.1 to 8.9.0 (#c727f40)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages from 2.4.1 to 3.0.4 (#e6fba58)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.0.5 to 1.3.0 (#3eca0fc)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.65 to 16.18.3 (#dd1dd48)
- **deps-dev:** bump typescript from 4.8.3 to 4.8.4 (#256db7b)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.59 to 16.11.65 (#55f4cb8)
- **deps-dev:** bump sinon from 14.0.0 to 14.0.1 (#8028c76)
- **docker:** change base image to use bullseye-slim instead of buster-slim (#337666a)

### Ci

- **ab-sync:** update action to v2.1 (#2bc20d2)
- **actions:** update to actions/checkout[@v3](https://github.com/v3) (#70ffe9a)

### Feat

- **appversion:** adds appversion to version api (#2fc8e01)
- **maintenance:** adds syncip command to the maintenance task ([#740](https://github.com/open-amt-cloud-toolkit/rps/issues/740)) (#036553b)

### Fix

- **activation:** adds mebx password to secret provider on reconfigure (#03c47c5)
- **domains:** allow subdomains w/ matching root domain (#dacc97c)

### Refactor

- **amtPwd:** update to generate random password if not provided ([#743](https://github.com/open-amt-cloud-toolkit/rps/issues/743)) (#a3c3f26)
- **network:** by default enables local profile synchronization for wifi (#329f0bb)

### Test

- **getVersion:** fixes getVersion tests (#72d46f5)

<a name="2.5.0"></a>

## [2.5.0] - 2022-10-05

### Build

- **deps:** bump pg from 8.7.3 to 8.8.0 (#bddf6bf)
- **deps:** bump ws from 8.8.0 to 8.8.1 (#1d2c4a9)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#825c0de)
- **deps:** bump xstate from 4.33.5 to 4.33.6 (#aa96975)
- **deps:** bump winston from 3.7.2 to 3.8.1 (#21db422)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#8d1b264)
- **deps:** bump uuid from 8.3.2 to 9.0.0 (#fcd9007)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#2c2bf35)
- **deps:** bump winston from 3.8.1 to 3.8.2 (#f3c1ea7)
- **deps:** bump express-validator from 6.14.1 to 6.14.2 (#5e7ca44)
- **deps:** bump xstate from 4.33.4 to 4.33.5 ([#713](https://github.com/open-amt-cloud-toolkit/rps/issues/713)) (#5819bd1)
- **deps:** bump xstate from 4.33.2 to 4.33.4 (#7a4b7d9)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.49 to 16.11.54 (#a7699de)
- **deps-dev:** bump jest-junit from 14.0.0 to 14.0.1 (#0706707)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.54 to 16.11.56 (#54ab968)
- **deps-dev:** bump typescript from 4.7.4 to 4.8.2 (#d5b3aa3)
- **deps-dev:** bump typescript from 4.8.2 to 4.8.3 (#d4b373f)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.48 to 16.11.49 (#8618819)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.47 to 16.11.48 (#1815c00)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.56 to 16.11.58 (#879aac6)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.46 to 16.11.47 (#c364ba8)
- **deps-dev:** bump jest-junit from 13.2.0 to 14.0.0 (#632a923)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.45 to 16.11.46 (#c0ab520)
- **deps-dev:** bump jest-sinon from 1.0.4 to 1.1.0 (#6b4a3aa)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.0.2 to 1.0.4 (#ef4c428)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.58 to 16.11.59 (#bbd3dd5)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.13 to 4.17.14 (#09a9f35)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.0.4 to 1.0.5 (#fbd958f)
- **deps-dev:** bump [@types](https://github.com/types)/node from 16.11.19 to 16.11.45 (#1e69710)
- **deps-dev:** bump nodemon from 2.0.16 to 2.0.19 (#f885519)
- **deps-dev:** bump typescript from 4.7.3 to 4.7.4 (#6a98685)
- **deps-dev:** bump nodemon from 2.0.19 to 2.0.20 (#877a116)

### Chore

- update changelog and bump package.json version for release (#6993b4f)

### Docs

- updates changelog for v2.5.0 (#fdd69f5)

### Feat

- **domains:** cert password authentication on submit (#e0c068e)
- **profile:** adds amt features config state machine ([#706](https://github.com/open-amt-cloud-toolkit/rps/issues/706)) (#a778930)

### Fix

- certManager filename causing build failure in docker (#ce555dc)
- **api:** create endpoints now rollback db if vault fails (#99b2b56)
- **cira:** deletes certificates when unconfiguring previous settings ([#673](https://github.com/open-amt-cloud-toolkit/rps/issues/673)) (#0fd112b)
- **profile features:** corrected CIM_KVMRedirection enum comparison ([#711](https://github.com/open-amt-cloud-toolkit/rps/issues/711)) (#1245cb5)

### Refactor

- **activation:** adds specific error message to provision cert ([#727](https://github.com/open-amt-cloud-toolkit/rps/issues/727)) (#4bb6e11)
- **activation:** adds xstate framework for activation (#5e00101)
- **cira:** cira config uses xstate ([#698](https://github.com/open-amt-cloud-toolkit/rps/issues/698)) (#21a2792)
- **config:** remove unnused amtusername (#9b6044b)
- **deactivation:** update error message (#c3a2c2a)
- **deactivation:** adds checks for secret provider responses ([#730](https://github.com/open-amt-cloud-toolkit/rps/issues/730)) (#55791e4)
- **deactivation:** adds xstate framework for deactivation (#9f1b25e)
- **interfaces:** remove unused refactored code ([#694](https://github.com/open-amt-cloud-toolkit/rps/issues/694)) (#82dc0ee)
- **maintenance:** uses xstate for maintenance tasks ([#693](https://github.com/open-amt-cloud-toolkit/rps/issues/693)) (#50f8aa8)
- **networkConfiguration:** adds xstate framework to network configuration (#49a8b92)
- **reconfigure:** updated to reconfigure a device ([#712](https://github.com/open-amt-cloud-toolkit/rps/issues/712)) (#4b1de24)
- **status:** formats network status message (#cf76d89)
- **test:** adds unit tests to activation state machine ([#697](https://github.com/open-amt-cloud-toolkit/rps/issues/697)) (#25c5bcb)
- **tls:** tls configuration now uses xstate (#9a4d93b)

<a name="v2.4.0"></a>

## [v2.4.0] - 2022-07-05

### Build

- **deps:** bump ws from 8.7.0 to 8.8.0 (#1fe1bde)
- **deps:** bump ws from 8.6.0 to 8.7.0 (#e2877cb)
- **deps:** bump got from 11.8.3 to 11.8.5 (#30e0670)
- **deps:** bump express-validator from 6.14.0 to 6.14.1 (#7ec4d07)
- **deps-dev:** bump typescript from 4.7.2 to 4.7.3 (#a2e6cd1)
- **deps-dev:** bump typescript from 4.6.4 to 4.7.2 (#103fa24)

### Ci

- rename test output files (#95f8002)
- remove node 12 and add 18 for build (#a98387c)
- **codedql:** upgrade codeql to v2 (#ff43898)
- **jest:** upload junit results as built artifact (#ddd5953)
- **postman:** add test result output in json and junit (#b683971)

### Feat

- **concurrency:** adds 409/412 response codes for resource conflicts (#13a1522)
- **network:** support WiFi only activation and provisioning ([#655](https://github.com/open-amt-cloud-toolkit/rps/issues/655)) (#c3ce5ed)
- **profile:** added user consent, kvm, sol and ider to AMT profile ([#651](https://github.com/open-amt-cloud-toolkit/rps/issues/651)) (#3306ae3)

### Fix

- **cira:** added an error message when failed to remove certs ([#664](https://github.com/open-amt-cloud-toolkit/rps/issues/664)) (#645d28a)

### Test

- **postman:** automated rps (#1d59926)

<a name="v2.3.2"></a>

## [v2.3.2] - 2022-06-15

### Fix

- **dependencies:** resolve peer dependencies for eslint (#e595d4e)

<a name="v2.3.1"></a>

## [v2.3.1] - 2022-05-13

### Build

- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#f6625cc)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#0d6f9e1)
- **deps-dev:** bump sinon from 13.0.2 to 14.0.0 (#c9f61e6)

### Fix

- **validator:** remove uuid format check (#c0b0600)

<a name="v2.3.0"></a>

## [v2.3.0] - 2022-05-11

### Build

- **deps:** bump minimist from 1.2.5 to 1.2.6 (#24478f5)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#1d1fa34)
- **deps:** bump ws from 8.5.0 to 8.6.0 (#8960732)
- **deps:** bump node-forge from 1.0.0 to 1.3.0 (#9816439)
- **deps:** bump express from 4.18.0 to 4.18.1 (#bbf2cea)
- **deps:** bump node-forge from 1.0.0 to 1.3.0 test update (#7dd4d8b)
- **deps:** bump express from 4.17.3 to 4.18.0 (#51107d7)
- **deps:** bump body-parser from 1.19.2 to 1.20.0 (#72bc77d)
- **deps:** bump node-forge from 1.3.0 to 1.3.1 (#8c2b025)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#90150bb)
- **deps:** bump winston from 3.6.0 to 3.7.2 (#83c9bee)
- **deps-dev:** bump jest-junit from 13.0.0 to 13.1.0 (#488c91d)
- **deps-dev:** bump eslint-plugin-import from 2.25.4 to 2.26.0 (#d5cca6f)
- **deps-dev:** bump typescript from 4.6.2 to 4.6.3 (#ffad86d)
- **deps-dev:** bump sinon from 13.0.1 to 13.0.2 (#50ee496)
- **deps-dev:** bump jest-junit from 13.1.0 to 13.2.0 (#7abca19)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.0.1 to 1.0.2 (#9594cfd)
- **deps-dev:** bump typescript from 4.6.3 to 4.6.4 (#0ce56c5)
- **deps-dev:** bump nodemon from 2.0.15 to 2.0.16 (#1a38228)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 27.4.1 to 27.5.0 (#29eb85f)
- **deps-dev:** bump ts-jest from 27.1.3 to 27.1.4 (#7349936)
- **version:** bump to v2.3.0 (#51e13a6)

### Ci

- swap our semantic pull request bot for Github Action (#2d66607)
- **lint:** adds semantic commit lints (#9ef4156)

### Docs

- update changelog for v2.3.0 (#a8f6f67)

### Feat

- **cira:** adds setting MpsType to 'both' (#a4a0017)

### Fix

- **cira:** removes DHCP check (#8ef1d52)
- **healthcheck:** handle vault missing (#5cd1627)
- **network:** handles put response for AMT_generalsettings ([#638](https://github.com/open-amt-cloud-toolkit/rps/issues/638)) (#5234e9b)
- **network:** handles when only one ethernet port setting (#5db81fc)
- **nonce:** set nonce to 8 character hexadecimal ([#609](https://github.com/open-amt-cloud-toolkit/rps/issues/609)) (#01fda14)

### Refactor

- **websockets:** add input validation checks (#0725fce)

### Test

- **network:** add tests for single and array ethernetportsettings (#6506cf1)

<a name="v2.2.0"></a>

## [v2.2.0] - 2022-03-18

### Build

- **deps:** bump ws from 8.4.0 to 8.4.2 (#5841c98)
- **deps:** bump mqtt from 4.3.6 to 4.3.7 (#2fd7a96)
- **deps:** bump got from 11.8.2 to 11.8.3 (#6cc2bd6)
- **deps:** bump validator from 13.6.0 to 13.7.0 (#cf47798)
- **deps:** remove request and eslint-plugin-standard (#a1c3862)
- **deps:** bump ws from 8.2.3 to 8.3.0 (#ab642d9)
- **deps:** bump express-promise-router from 4.1.0 to 4.1.1 (#e6b9919)
- **deps:** bump body-parser from 1.19.1 to 1.19.2 (#8453aad)
- **deps:** bump express-validator from 6.13.0 to 6.14.0 (#e91439d)
- **deps:** bump mqtt from 4.3.5 to 4.3.6 (#1579810)
- **deps:** bump express from 4.17.2 to 4.17.3 (#688e8ed)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#5c49e2c)
- **deps:** bump winston from 3.5.1 to 3.6.0 (#8464c8b)
- **deps:** bump mqtt from 4.3.4 to 4.3.5 (#be847cb)
- **deps:** bump body-parser from 1.19.0 to 1.19.1 (#92a2320)
- **deps:** bump express from 4.17.1 to 4.17.2 (#d87414b)
- **deps:** bump ws from 8.4.2 to 8.5.0 (#5362fd5)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#560](https://github.com/open-amt-cloud-toolkit/rps/issues/560)) (#8574583)
- **deps:** bump ws from 8.3.0 to 8.4.0 (#40e8263)
- **deps:** bump pg from 8.7.1 to 8.7.3 (#50c3cb5)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages ([#551](https://github.com/open-amt-cloud-toolkit/rps/issues/551)) (#3d662d7)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#707369e)
- **deps:** bump mqtt from 4.2.8 to 4.3.2 (#4c47faf)
- **deps:** bump winston from 3.5.0 to 3.5.1 (#cd00b17)
- **deps:** bump winston from 3.4.0 to 3.5.0 (#7513ffb)
- **deps:** bump mqtt from 4.3.2 to 4.3.4 (#aa49a7c)
- **deps:** bump [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#4541a1a)
- **deps:** bump node-forge from 0.10.0 to 1.2.0 (#3560320)
- **deps:** bump winston from 3.3.3 to 3.4.0 (#5065d13)
- **deps:** add [@open](https://github.com/open)-amt-cloud-toolkit/wsman-messages (#08d607b)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.2.2 to 8.2.3 (#29001e3)
- **deps-dev:** bump jest from 26.6.3 to 27.4.7 ([#512](https://github.com/open-amt-cloud-toolkit/rps/issues/512)) (#c7a123d)
- **deps-dev:** bump typescript from 4.5.4 to 4.5.5 (#1347cce)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.10 to 1.0.0 (#c3ea913)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.6.3 to 8.6.4 (#f5c857f)
- **deps-dev:** bump ts-jest from 27.1.2 to 27.1.3 (#8278d00)
- **deps-dev:** bump eslint-plugin-promise from 5.2.0 to 6.0.0 (#4491ae9)
- **deps-dev:** bump sinon from 12.0.1 to 13.0.0 (#07a6281)
- **deps-dev:** bump eslint-plugin-import from 2.25.3 to 2.25.4 (#6fc34fa)
- **deps-dev:** bump sinon from 13.0.0 to 13.0.1 (#410e0f4)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.6.2 to 8.6.3 (#aa3a4ce)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 27.0.3 to 27.4.0 (#673df69)
- **deps-dev:** bump jest from 27.4.7 to 27.5.0 (#e12c0a5)
- **deps-dev:** bump typescript from 4.5.2 to 4.5.4 (#25d6a91)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.6.1 to 8.6.2 (#9c85f2d)
- **deps-dev:** bump jest from 27.5.0 to 27.5.1 (#f8d0469)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.5.2 to 8.5.3 ([#590](https://github.com/open-amt-cloud-toolkit/rps/issues/590)) (#82d6a41)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 27.4.0 to 27.4.1 (#3ec69a0)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.2.0 to 8.2.2 (#3bac229)
- **deps-dev:** bump typescript from 4.5.5 to 4.6.2 (#f86655d)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 8.2.3 to 8.5.2 (#89b906a)
- **deps-dev:** bump eslint-plugin-promise from 5.1.1 to 5.2.0 (#a5b3a08)
- **deps-dev:** bump eslint-plugin-import from 2.25.2 to 2.25.3 (#9e77a05)
- **deps-dev:** bump typescript from 4.4.4 to 4.5.2 (#f723021)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 27.0.2 to 27.0.3 (#0600d21)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.6.4 to 8.6.5 (#9ad9116)
- **deps-dev:** bump sinon from 12.0.0 to 12.0.1 (#960905a)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.9 to 0.10.10 (#8874655)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 1.0.0 to 1.0.1 (#2b988db)
- **deps-dev:** bump nodemon from 2.0.14 to 2.0.15 (#bb97764)
- **deps-dev:** bump sinon from 11.1.2 to 12.0.0 (#8dc6a69)
- **deps-dev:** bump [@types](https://github.com/types)/body-parser from 1.19.1 to 1.19.2 (#f0a14f4)
- **node:** bump from 14.x to 16.x (#5af1406)

### Ci

- **jenkinsfile:** removes protex scan (#98d7d3b)
- **test:** add unit test output report (#9a1ea0b)
- **workflow:** optimizes node CI (#c8f18a1)

### Docs

- update changelog (#f399ae4)
- **swagger:** removes swagger from source control (#2c8e117)

### Feat

- **activation:** add already activated device to toolkit ([#476](https://github.com/open-amt-cloud-toolkit/rps/issues/476)) (#ae11da5)
- **healthcheck:** provides API Route for status of vault and db (#9572d85)

### Fix

- verifies amt password if device is already activated and exists in toolkit ([#478](https://github.com/open-amt-cloud-toolkit/rps/issues/478)) (#ecbdb96)
- **cira:** randomly generate environment detection ([#554](https://github.com/open-amt-cloud-toolkit/rps/issues/554)) (#484a927)
- **validator.ts:** handles ccm activation flow when device is already in ccm ([#598](https://github.com/open-amt-cloud-toolkit/rps/issues/598)) (#d8824d7)

### Refactor

- **activation:** handle when too many auth failures (#fa566f4)
- **activator:** optimize code readability (#67e5950)
- **activator:** adds wmsan_messages and unit tests ([#541](https://github.com/open-amt-cloud-toolkit/rps/issues/541)) (#68f96a9)
- **cira:** adds wsman-messages and unit tests ([#567](https://github.com/open-amt-cloud-toolkit/rps/issues/567)) (#841bfb1)
- **clientManager:** simplify client manager ([#563](https://github.com/open-amt-cloud-toolkit/rps/issues/563)) (#05b7180)
- **deactivator:** adds wmsan_messages and unit tests ([#545](https://github.com/open-amt-cloud-toolkit/rps/issues/545)) (#36f97d5)
- **dto:** convert AMTdeviceDTO from class to interface type in /models (#a517218)
- **maintenance:** adds wmsan_messages and unit tests ([#559](https://github.com/open-amt-cloud-toolkit/rps/issues/559)) (#9907289)
- **network:** adds wsman-messages and unittests (#0f147f4)
- **node-forge:** migrate base64 encode/decode to use Buffer instead of node forge ([#555](https://github.com/open-amt-cloud-toolkit/rps/issues/555)) (#4873f89)
- **randPass:** removes '&' from server side random password generation (#dfc813a)
- **routes:** rename route filenames and add test skeletons (#8715943)
- **rps:** remove node-vault This PR replaces node-vault with standard REST calls to vault using got. (#0385eab)
- **secrets:** fix updated API call to correctly remove device secret (#538deee)
- **test:** move tests to live alongside file (#7005c38)
- **tls:** removes use of js amt-libraries (#4c1074a)
- **wifi:** ensures wifi configuration completes successfully (#5b8b51f)

### Test

- **certManager:** increases code coverage (#665fb5f)
- **health:** Adding unit test to health ([#537](https://github.com/open-amt-cloud-toolkit/rps/issues/537)) (#35c6379)
- **middleware:** Adding unit test to middleware (#bb9dde3)
- **routes:** increase coverage of "all" api calls (#bb1fc7c)
- **routes:** Adding unit test to index (#267a35f)
- **routes:** handle happy path cases (#aed6456)
- **routes:** Adding unit test for index (#d907610)
- **tls:** increases code coverage for tls configurator (#deb8dba)
- **utils:** Adding test to parseEnvValue (#908b2ab)
- **version:** Adding test to version (#8430d76)

<a name="v2.1.0"></a>

## [v2.1.0] - 2021-11-08

### Build

- **deps:** bump express-validator from 6.12.2 to 6.13.0 (#51cb84a)
- **deps:** bump express-validator from 6.12.1 to 6.12.2 (#e7f01f5)
- **deps:** bump ws from 8.2.2 to 8.2.3 (#64fb10f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.31.0 to 4.32.0 (#d6ba015)
- **deps-dev:** bump nodemon from 2.0.13 to 2.0.14 (#1d2865c)
- **deps-dev:** bump typescript from 4.4.3 to 4.4.4 (#e8ca23c)
- **deps-dev:** bump eslint-plugin-import from 2.24.2 to 2.25.2 (#8329e33)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.5 to 0.10.8 (#781addc)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#eb0d641)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.32.0 to 4.33.0 (#6104305)
- **deps-dev:** bump eslint-plugin-promise from 5.1.0 to 5.1.1 (#d55f8f0)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#c573589)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.8 to 0.10.9 (#6a241bd)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 27.0.1 to 27.0.2 (#b63e011)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 7.4.7 to 8.2.0 (#a896fa1)
- **deps-dev:** bump nodemon from 2.0.12 to 2.0.13 (#964ff96)
- **deps-dev:** bump typescript from 4.4.2 to 4.4.3 (#910cc6d)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.4 to 0.10.5 (#88275e8)
- **version:** bump to v2.1.0 (#50ba659)

### Ci

- rename master to main for jobs (#439ae6e)

### Docs

- adds issue template (#1958a08)
- add contributing guidlines (#05b3843)
- **changelog:** update changelog (#2fe5a1e)
- **github:** add pull request template (#72aa4d8)
- **swagger:** update version to 2.0.0 (#5425a27)

### Feat

- **maintenance:** added a task to sync time on AMT ([#459](https://github.com/open-amt-cloud-toolkit/rps/issues/459)) (#faa4b2c)
- **tls:** configure amt device with tls (#6ed238e)

### Fix

- **activation:** sets mebx password if not updated ([#463](https://github.com/open-amt-cloud-toolkit/rps/issues/463)) (#95cdf41)
- **api:** restricted 8 wi-fi profiles to amt profile ([#452](https://github.com/open-amt-cloud-toolkit/rps/issues/452)) (#8523955)
- **device:** update tags execute after device exists check (#783a7b1)
- **vault:** removed storing random ccm password in vault profile ([#455](https://github.com/open-amt-cloud-toolkit/rps/issues/455)) (#8107375)

### Refactor

- **api:** remove password validation from domain cert upload (#d456103)

### Test

- **tls:** test tls feature (#07ec59a)

<a name="v2.0.1"></a>

## [v2.0.1] - 2021-09-22

### Build

- **deps:** bump tmpl from 1.0.4 to 1.0.5 (#53b175f)
- **version:** update to v2.0.1 (#1222ff7)

### Ci

- azure boards issue sync (#a730ce7)

### Docs

- **changelog:** update changelog (#3ef2dc7)

### Fix

- **mqtt:** topic publishing is now rps/events (#d8cab2d)

<a name="v2.0.0"></a>

## [v2.0.0] - 2021-09-15

### Build

- update version to v2.0.0 (#1dbd15c)
- **deps:** bump ws from 7.5.3 to 8.2.1 (#5ebdc3f)
- **deps:** bump ws from 8.2.1 to 8.2.2 (#8506620)
- **deps:** bump path-parse from 1.0.6 to 1.0.7 (#6cf900e)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.30.0 to 4.31.0 (#84964a7)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.3 to 0.10.4 (#a39bb6a)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.29.3 to 4.30.0 (#68d69ea)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#d8868a3)
- **deps-dev:** bump eslint-config-standard-with-typescript (#e52a541)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#5358336)
- **deps-dev:** bump eslint-plugin-import from 2.24.1 to 2.24.2 ([#394](https://github.com/open-amt-cloud-toolkit/rps/issues/394)) (#35f9fd5)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#391](https://github.com/open-amt-cloud-toolkit/rps/issues/391)) (#34cd325)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.29.2 to 4.29.3 (#cfe2ea9)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 26.0.24 to 27.0.1 (#4e4f1d6)
- **deps-dev:** bump eslint-plugin-import from 2.24.0 to 2.24.1 (#05aa5a6)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.29.1 to 4.29.2 (#6ed304c)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#78947a4)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.2 to 0.10.3 (#dade1b6)
- **deps-dev:** bump typescript from 4.3.5 to 4.4.2 (#444bd5d)

### Docs

- **changelog:** update changelog (#15ca5ec)

### Feat

- **ciraconfig:** allow null values for ciraconfigname in profile edit (#f3b2659)
- **multitenancy:** add support for multiple tenants (#bbbdf95)

### Fix

- **activation:** update client response message (#23a7a0b)
- **activation:** now device is saved after activation in acm ([#416](https://github.com/open-amt-cloud-toolkit/rps/issues/416)) (#c1b02f4)
- **dbquery:** wifi configs incorrectly joined with AMT Profiles ([#415](https://github.com/open-amt-cloud-toolkit/rps/issues/415)) (#81e2198)
- **errors:** return error name while delete request fails (#bf1f76c)
- **mqtt:** corrects messages for 'getAll' requests (#8ee8964)
- **mqtt:** adds activation success message (#cfd6a34)
- **multitenancy:** device creation with MPS now includes tenantId (#e01cd79)
- **network:** now removes all the profiles with proirity 0 ([#424](https://github.com/open-amt-cloud-toolkit/rps/issues/424)) (#b00e6a9)
- **network:** get wifi passphrase from vault ([#409](https://github.com/open-amt-cloud-toolkit/rps/issues/409)) (#35532d2)
- **parser:** handle when guid is sent as string or buffer (#fdff8bf)
- **wireless:** Updated passphrase key name in vault to sync with other keys ([#419](https://github.com/open-amt-cloud-toolkit/rps/issues/419)) (#313daa2)

### Refactor

- **database:** simplify database organization (#9570a01)
- **database:** simplify database organization (#93803a8)
- **docker:** remove old scripts (#c5d3af4)
- **interfaces:** organize interfaces in one location (#1a9f2c4)
- **interfaces:** clean up naming convention (#7ebedfa)
- **profile:** adds server side pass gen (#fddb57e)
- **secrets:** remove unused interface functions (#b4cdb96)
- **sslpostgres:** removed username, password and enabled ssl (#8ad5ead)
- **types:** add types for express (#bda26af)
- **validator:** move API validation to middleware (#f06e5de)

### BREAKING CHANGE

tenantId is a new field in the db and all queries now require it

<a name="v1.5.0"></a>

## [v1.5.0] - 2021-08-12

### Build

- **deps:** bump express-validator from 6.12.0 to 6.12.1 (#9d64d0d)
- **deps:** bump node-vault from 0.9.21 to 0.9.22 (#3c5b63f)
- **deps:** bump ws from 7.5.0 to 7.5.1 (#e810305)
- **deps:** bump ws from 7.5.1 to 7.5.2 ([#321](https://github.com/open-amt-cloud-toolkit/rps/issues/321)) (#ba7acfd)
- **deps:** bump ws from 7.5.2 to 7.5.3 (#afa15de)
- **deps:** bump pg from 8.6.0 to 8.7.1 (#ad5ca5e)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.26.1 to 4.27.0 (#70033b3)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.28.4 to 4.28.5 (#29f013d)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#162b2d6)
- **deps-dev:** bump sinon from 11.1.1 to 11.1.2 (#2e56653)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.28.2 to 4.28.4 (#9363278)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 7.4.6 to 7.4.7 (#25f91ec)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.10.0 to 0.10.2 (#dc10ca8)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.12 to 4.17.13 (#bcbd64a)
- **deps-dev:** bump eslint from 7.31.0 to 7.32.0 (#2cbe72a)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#155269c)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 8.6.0 to 8.6.1 (#2153a3f)
- **deps-dev:** bump eslint from 7.30.0 to 7.31.0 ([#340](https://github.com/open-amt-cloud-toolkit/rps/issues/340)) (#82b0d51)
- **deps-dev:** bump nodemon from 2.0.9 to 2.0.12 (#fdb16d0)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 26.0.23 to 26.0.24 ([#328](https://github.com/open-amt-cloud-toolkit/rps/issues/328)) (#4e54c0c)
- **deps-dev:** bump [@types](https://github.com/types)/body-parser from 1.19.0 to 1.19.1 ([#331](https://github.com/open-amt-cloud-toolkit/rps/issues/331)) (#9cb081c)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#325](https://github.com/open-amt-cloud-toolkit/rps/issues/325)) (#fd94a29)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.28.5 to 4.29.1 ([#367](https://github.com/open-amt-cloud-toolkit/rps/issues/367)) (#e469b38)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 7.4.5 to 7.4.6 ([#324](https://github.com/open-amt-cloud-toolkit/rps/issues/324)) (#592213e)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.28.1 to 4.28.2 ([#326](https://github.com/open-amt-cloud-toolkit/rps/issues/326)) (#0e49242)
- **deps-dev:** bump eslint from 7.29.0 to 7.30.0 (#2192646)
- **deps-dev:** bump typescript from 4.3.4 to 4.3.5 (#e3f2cf4)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.27.0 to 4.28.1 (#9d72ea2)
- **deps-dev:** bump nodemon from 2.0.8 to 2.0.9 (#e8598ee)
- **deps-dev:** bump nodemon from 2.0.7 to 2.0.8 (#84b325f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#311](https://github.com/open-amt-cloud-toolkit/rps/issues/311)) (#56db326)
- **deps-dev:** bump eslint-plugin-import from 2.23.4 to 2.24.0 ([#366](https://github.com/open-amt-cloud-toolkit/rps/issues/366)) (#89ccd76)
- **deps-dev:** bump eslint from 7.28.0 to 7.29.0 (#0d8a0bd)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.17.3 to 14.17.4 (#6a8812f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#e182e98)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#368](https://github.com/open-amt-cloud-toolkit/rps/issues/368)) (#54d1087)
- **version:** bump to v1.5.0 ([#376](https://github.com/open-amt-cloud-toolkit/rps/issues/376)) (#429fbdb)

### Docs

- update copyright label (#341039e)
- **api:** updated api documentation ([#319](https://github.com/open-amt-cloud-toolkit/rps/issues/319)) (#7f88085)
- **readme:** docker change (#7cc208b)
- **readme:** update to v1.4.0 (#1abf070)
- **security:** added SECURITY.md file (#f84d79b)
- **security:** added security.md file (#b8a743e)

### Feat

- **actions:** added wifi configuration on the amt device ([#333](https://github.com/open-amt-cloud-toolkit/rps/issues/333)) (#e7d6ab0)
- **api:** add pagination following odata spec ([#348](https://github.com/open-amt-cloud-toolkit/rps/issues/348)) (#47fc760)
- **api:** integrated wifi configurations with AMT profile ([#318](https://github.com/open-amt-cloud-toolkit/rps/issues/318)) (#ea56267)
- **api:** added new wifi api ([#307](https://github.com/open-amt-cloud-toolkit/rps/issues/307)) (#dc0f5a1)
- **mqtt:** Adds event logging to rps (#2e01558)

### Fix

- db script has duplicate wireless config tables ([#327](https://github.com/open-amt-cloud-toolkit/rps/issues/327)) (#185172f)
- **activation:** updated client response message to json ([#352](https://github.com/open-amt-cloud-toolkit/rps/issues/352)) (#ced7fc2)
- **api:** ciraconfigname accepts null values now (#a4f190e)
- **api:** removed network config (#c590f0f)
- **db:** updated db mappings ([#336](https://github.com/open-amt-cloud-toolkit/rps/issues/336)) (#688475e)
- **docs:** updated swagger documentation as per latest api changes (#a6ed57b)

### Refactor

- **db:** removed unused configuration script from profiles ([#312](https://github.com/open-amt-cloud-toolkit/rps/issues/312)) (#4e38fae)
- **logging:** changed vault key to be hard coded (#eef6a22)
- **logging:** removed key logging (#355b5a4)
- **logging:** removed vault log statement (#e0ced54)
- **logging:** removed logging sensitive data (#6ad8a2c)
- **logging:** updated log messages (#4e683f7)

### BREAKING CHANGE

removed configuration_script column from profiles db

<a name="v1.4.0"></a>

## [v1.4.0] - 2021-06-23

### Build

- **dep:** bump color-string to 1.5.5 (#0e7455b)
- **deps:** bump normalize-url from 4.5.0 to 4.5.1 (#b5c68c7)
- **deps:** bump express-validator from 6.10.1 to 6.11.1 (#a351ac6)
- **deps:** bump hosted-git-info from 2.8.8 to 2.8.9 (#ce17106)
- **deps:** bump ws from 7.4.5 to 7.4.6 (#4d399b6)
- **deps:** bump express-validator from 6.11.1 to 6.12.0 ([#290](https://github.com/open-amt-cloud-toolkit/rps/issues/290)) (#2a331f1)
- **deps:** bump express-ws from 4.0.0 to 5.0.2 ([#279](https://github.com/open-amt-cloud-toolkit/rps/issues/279)) (#391ae2f)
- **deps:** bump ws from 7.4.6 to 7.5.0 ([#295](https://github.com/open-amt-cloud-toolkit/rps/issues/295)) (#e8ae0a1)
- **deps:** bump glob-parent from 5.1.1 to 5.1.2 (#9365b3d)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#def2289)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#580fea5)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.26.0 to 4.26.1 ([#278](https://github.com/open-amt-cloud-toolkit/rps/issues/278)) (#d642fc0)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.9.9 to 0.10.0 ([#277](https://github.com/open-amt-cloud-toolkit/rps/issues/277)) (#1df53c0)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#280](https://github.com/open-amt-cloud-toolkit/rps/issues/280)) (#c4e9c7e)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.17.2 to 14.17.3 ([#281](https://github.com/open-amt-cloud-toolkit/rps/issues/281)) (#935044d)
- **deps-dev:** bump eslint from 7.27.0 to 7.28.0 (#679104f)
- **deps-dev:** bump eslint-plugin-import from 2.23.3 to 2.23.4 (#6ff1281)
- **deps-dev:** bump eslint-plugin-import from 2.22.1 to 2.23.2 (#0aa6fa0)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.17.1 to 14.17.2 (#ea74ff3)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.24.0 to 4.26.0 (#e9edde0)
- **deps-dev:** bump typescript from 4.2.4 to 4.3.2 (#c4f2a81)
- **deps-dev:** bump ts-jest from 26.5.5 to 26.5.6 (#46cbc06)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.9.7 to 0.9.9 (#92442f8)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin ([#289](https://github.com/open-amt-cloud-toolkit/rps/issues/289)) (#863e3e9)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.17.0 to 14.17.1 (#063e4e6)
- **deps-dev:** bump [@types](https://github.com/types)/express from 4.17.11 to 4.17.12 (#5ddd544)
- **deps-dev:** bump eslint-config-standard from 16.0.2 to 16.0.3 (#9c653fc)
- **deps-dev:** bump sinon from 10.0.1 to 11.1.1 (#7a9dc70)
- **deps-dev:** bump [@types](https://github.com/types)/pg from 7.14.11 to 8.6.0 (#5ca6215)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.45 to 14.17.0 (#cd6ee2b)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#2bca3c0)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.22.0 to 4.22.1 (#ffb4f48)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.23.0 to 4.24.0 (#9730e07)
- **deps-dev:** bump eslint from 7.25.0 to 7.27.0 (#4d1dcb3)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.44 to 14.14.45 (#401efec)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 7.4.2 to 7.4.4 (#391d380)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 7.4.4 to 7.4.5 (#31462bd)
- **deps-dev:** bump typescript from 4.3.2 to 4.3.4 ([#298](https://github.com/open-amt-cloud-toolkit/rps/issues/298)) (#f4ae9b9)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.43 to 14.14.44 (#0f8128a)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.22.1 to 4.23.0 (#b327ea3)
- **docker:** set user as non root (#f8e7366)
- **version:** bump to v1.4.0 (#ea95076)

### Ci

- add codeql for code analysis (#c7ad021)
- **changelog:** add automation for changelog (#af0691a)

### Docs

- **api:** added license to swagger.yaml ([#242](https://github.com/open-amt-cloud-toolkit/rps/issues/242)) (#004e8c0)
- **package.json:** filled in additional info (#59351b9)

### Feat

- **api:** cira config will accept static or generates dynamic password ([#283](https://github.com/open-amt-cloud-toolkit/rps/issues/283)) (#ec1ec11)

### Fix

- **api:** mps password updates in vault on edit in cira profiles ([#303](https://github.com/open-amt-cloud-toolkit/rps/issues/303)) (#97a14ee)
- **api:** delete mps password when random generate password is true in ciraconfig edit ([#293](https://github.com/open-amt-cloud-toolkit/rps/issues/293)) (#6339a1b)
- **api:** updated mps api for device creation and deletion ([#245](https://github.com/open-amt-cloud-toolkit/rps/issues/245)) (#0e9fbbb)
- **swagger:** updated API documentation (#93d26c0)
- **swagger:** updated API documentation (#28ab03e)
- **swagger:** updated API documentation (#bd5ee49)
- **swagger:** updated API documentation (#ba4e238)
- **swagger:** updated API documentation (#f9ed938)

### Refactor

- **cira:** mps username and password are stored in db and vault respectively for each device ([#284](https://github.com/open-amt-cloud-toolkit/rps/issues/284)) (#c5aa6e3)
- **logging:** remove file transport for log output (#27a4978)
- **vault:** removed profile name prefixes for key names (#f3d2a13)

### BREAKING CHANGE

DB Schema changes for CIRA config to accept both static
and dynamic passwords.

Vault KEY names are changed

<a name="v1.3.0"></a>

## [v1.3.0] - 2021-05-06

### Build

- bump version in package.json and swagger (#bf94f12)
- **deps:** bump express-validator from 6.10.0 to 6.10.1 (#ee7c6ab)
- **deps:** bump ws from 7.4.4 to 7.4.5 (#fe90335)
- **deps:** bump pg from 8.5.1 to 8.6.0 (#70bca49)
- **deps-dev:** bump eslint from 7.24.0 to 7.25.0 (#65ba870)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 26.0.22 to 26.0.23 (#6eb70f3)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 7.4.1 to 7.4.2 (#15b5a0e)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.39 to 14.14.41 ([#212](https://github.com/open-amt-cloud-toolkit/rps/issues/212)) (#899435a)
- **deps-dev:** bump ts-jest from 26.5.4 to 26.5.5 ([#213](https://github.com/open-amt-cloud-toolkit/rps/issues/213)) (#a7ff95a)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.37 to 14.14.39 (#ea594dc)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.41 to 14.14.43 (#0f3b3df)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#d6f9285)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.21.0 to 4.22.0 (#807c4c9)
- **deps-dev:** bump typescript from 4.2.3 to 4.2.4 (#bcc79f8)
- **deps-dev:** bump eslint-plugin-promise from 4.3.1 to 5.1.0 (#48d224f)
- **deps-dev:** bump eslint from 7.23.0 to 7.24.0 (#484f73a)
- **deps-dev:** bump sinon from 10.0.0 to 10.0.1 (#f1a43a0)
- **deps-dev:** bump typescript from 4.2.3 to 4.2.4 (#bd7b129)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.20.0 to 4.21.0 (#2f41ff0)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#2489246)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 7.4.0 to 7.4.1 (#21667b8)

### Ci

- update API tests (#c0f1acf)

### Docs

- **changelog:** add v1.3.0 (#12e2285)
- **swagger:** update auth (#ff64412)

### Fix

- mps registration for metadata (#d5a9c71)
- **acm:** updated device secret store flow to be more reliable ([#194](https://github.com/open-amt-cloud-toolkit/rps/issues/194)) (#9f021ac)
- **activator:** saving mebx password in vault (#ea4bb91)
- **cira:** update cira config to remove existing configurations ([#190](https://github.com/open-amt-cloud-toolkit/rps/issues/190)) (#afc9308)
- **cira:** cira config is case insensitive to pull the data from vault ([#217](https://github.com/open-amt-cloud-toolkit/rps/issues/217)) (#2fb9b37)
- **dockerfile:** Update Dockerfile (#849348d)
- **dockerfile:** added license to dockerfile (#d4f8839)
- **domains:** update domain properly sets keys in vault (#c7d4c4a)
- **heartbeat:** slowed heartbeat to every 1 second (#cb6bb08)
- **postman:** added postman tests to test profile name case insensitivity (#5b0f638)

### Refactor

- remove certs, cors, APIKEY from RPS (#54c1de9)
- update MPS api call (#fba74f4)
- **activation:** merged ACM and CCM flows (#9dd40b8)
- **devmode:** remove devmode (#ad9bc6a)
- **dockerfile:** removed netcat (#bc6b5eb)
- **heartbeat:** changed heartbeat to 5 second (#8b59535)
- **vault:** vault is required in all modes (#0046136)

### Test

- update API test to remove port (#d1cce2f)

### BREAKING CHANGE

Auth now handled by kong

<a name="v1.2.0"></a>

## [v1.2.0] - 2021-04-02

### Build

- update dockerfile to node 14-buster-slim (#4b7b854)
- **dep:** force latest lodash (#08b32cf)
- **deps:** bump express-promise-router from 4.0.1 to 4.1.0 (#93f0f01)
- **deps:** bump crypto-random-string from 3.3.0 to 3.3.1 (#23d5ee5)
- **deps:** bump [@types](https://github.com/types)/pg from 7.14.9 to 7.14.10 (#3211236)
- **deps:** bump ws from 7.4.2 to 7.4.3 (#7ec3a7a)
- **deps:** bump express-validator from 6.9.2 to 6.10.0 (#0d3eb42)
- **deps:** bump [@types](https://github.com/types)/pg from 7.14.10 to 7.14.11 (#67a809b)
- **deps:** bump ws from 7.4.3 to 7.4.4 (#3b30f96)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.35 to 14.14.36 (#6d631f8)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.18.0 to 4.19.0 (#6ac68bb)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 26.0.20 to 26.0.21 (#d599c40)
- **deps-dev:** bump ts-jest from 26.5.3 to 26.5.4 (#94ac75f)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.17.0 to 4.18.0 (#4d79af8)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#d7900bf)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.33 to 14.14.35 (#d3f3776)
- **deps-dev:** bump eslint from 7.21.0 to 7.22.0 (#d338358)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.32 to 14.14.33 (#d36016a)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#5828079)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.16.1 to 4.17.0 (#3b8250d)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#f645db4)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.31 to 14.14.32 (#03ab7ab)
- **deps-dev:** bump typescript from 4.2.2 to 4.2.3 (#a2f7899)
- **deps-dev:** bump sinon from 9.2.4 to 10.0.0 (#f4edfdb)
- **deps-dev:** bump ts-jest from 26.5.2 to 26.5.3 (#6cd9144)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#732aee4)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.15.2 to 4.16.1 (#015ff78)
- **deps-dev:** bump eslint from 7.20.0 to 7.21.0 (#b92e1bd)
- **deps-dev:** bump ts-jest from 26.5.1 to 26.5.2 (#e78b91e)
- **deps-dev:** bump typescript from 4.1.5 to 4.2.2 (#a3cb1a5)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 26.0.21 to 26.0.22 (#aa96563)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.15.1 to 4.15.2 (#1b11f99)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#3d53af2)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.28 to 14.14.31 (#3ca0f16)
- **deps-dev:** bump typescript from 3.9.7 to 4.1.5 (#71138e6)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.36 to 14.14.37 (#54672b2)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.19.0 to 4.20.0 (#456e2d7)
- **deps-dev:** bump eslint from 7.19.0 to 7.20.0 (#e31fd87)
- **deps-dev:** bump eslint from 7.22.0 to 7.23.0 (#13ce270)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.14.2 to 4.15.1 (#5beff80)
- **deps-dev:** bump ts-jest from 26.5.0 to 26.5.1 (#5749ba4)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#35b40f0)
- **deps-dev:** bump eslint-plugin-promise from 4.2.1 to 4.3.1 (#802ec47)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#56c461d)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.22 to 14.14.28 (#c04722e)

### Ci

- add initial jenkinsfile (#daa035a)

### Docs

- add changelog (#e7a1bf1)
- **api:** add swagger.yaml (#8e02a1c)

### Feat

- **activation:** added a delay with configurable time after activation ([#167](https://github.com/open-amt-cloud-toolkit/rps/issues/167)) (#73d9a2f)
- **api:** api responses are changed to structured JSON (#4372f31)
- **api:** post api's respomd with appropriate object instead of success message ([#139](https://github.com/open-amt-cloud-toolkit/rps/issues/139)) (#6df11ca)
- **api:** add input validation to restful api (#f266933)
- **certs:** use environment variables to store certs for web socket ([#185](https://github.com/open-amt-cloud-toolkit/rps/issues/185)) (#5e85da8)
- **metadata:** add metadata registration with MPS (#e7c97c7)
- **tags:** register tags with MPS Metadata (#f9c6731)
- **tags:** add tagging support for AMT Configuration (#09ac5fb)

### Fix

- regression on endpoint for MPS /devices to /metadata (#91b6e58)
- **activation:** password not found issue resolved ([#136](https://github.com/open-amt-cloud-toolkit/rps/issues/136)) (#f4031f6)
- **api:** APIs should return consistent casing of properties (#f91a8e7)
- **api:** updated passwords to accept nulls in profile (#65155cb)
- **config:** default cors_origin to http://localhost:4200 (#f7c378f)
- **mps:** update endpoints for MPS registration (#a811c9d)
- **network-config:** using old propertyName for networkConfig (#197965d)
- **validation:** API validation no longer checks length if generate is false (#9158ab9)
- **validation:** commonName no longer enforced when not appropriate (#33eecea)

### Refactor

- api responses to return data (#98d4114)
- **api:** removed payload from the request json structure (#3810867)
- **api:** patch request will respond with updated properties (#87b6f8f)
- **config:** update default to use vault (#6479c7b)

### Test

- **api:** added unit tests to update amt profiles (#901742f)

### BREAKING CHANGE

Added heart beats after activation till the delay time completes

now API requests are without payload in object

PATCH now returns updated object and passwordlength properties renamed

APIs are updated to return properties with camelcase

API responses are structured and no longer return string messages

<a name="v1.1.0"></a>

## [v1.1.0] - 2021-02-11

### Build

- **config:** update cors defaults (#70fbf7e)
- **deps:** bump [@types](https://github.com/types)/pg from 7.14.8 to 7.14.9 (#dd8b21d)
- **deps:** bump ws from 7.4.1 to 7.4.2 (#4b5e2f5)
- **deps:** bump express-promise-router from 3.0.3 to 4.0.1 (#bed03b2)
- **deps:** bump [@types](https://github.com/types)/pg from 7.14.7 to 7.14.8 (#0b43c42)
- **deps-dev:** bump eslint from 7.17.0 to 7.18.0 (#6d688a5)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.14.0 to 4.14.1 (#72447d4)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#d849cae)
- **deps-dev:** bump sinon from 9.2.3 to 9.2.4 (#e1629d8)
- **deps-dev:** bump [@types](https://github.com/types)/node-forge from 0.9.6 to 0.9.7 (#9c95666)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.21 to 14.14.22 (#56a6998)
- **deps-dev:** bump eslint-config-standard-with-typescript (#030903a)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#3a83a2d)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.13.0 to 4.14.0 (#d2876eb)
- **deps-dev:** bump eslint from 7.18.0 to 7.19.0 (#6f62028)
- **deps-dev:** bump [@types](https://github.com/types)/node from 14.14.20 to 14.14.21 (#8617613)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.14.1 to 4.14.2 (#177ba51)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#2622978)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/eslint-plugin (#301fc84)
- **deps-dev:** bump [@types](https://github.com/types)/ws from 6.0.4 to 7.4.0 (#21c37dd)
- **deps-dev:** bump [@types](https://github.com/types)/jest from 26.0.19 to 26.0.20 (#3da1faf)
- **deps-dev:** bump ts-jest from 26.4.4 to 26.5.0 (#0f6f72b)
- **deps-dev:** bump sinon from 7.5.0 to 9.2.3 (#2f65321)
- **deps-dev:** bump ts-node from 8.6.2 to 9.1.1 (#616a461)
- **deps-dev:** bump [@types](https://github.com/types)/node-vault from 0.9.1 to 0.9.13 (#6e3f261)
- **deps-dev:** bump jest-sinon from 1.0.2 to 1.0.4 (#7354fca)
- **deps-dev:** bump nodemon from 2.0.3 to 2.0.7 (#07df0d0)
- **deps-dev:** bump [@typescript](https://github.com/typescript)-eslint/parser from 4.12.0 to 4.13.0 (#5daa3a0)

### Ci

- add types for conventional commits (#5f7fa3f)
- add docker push to ci (#dee9067)
- add lint to build requirements (#e7733ba)
- remove snyk from github actions (#d8c30e8)

### Docs

- add changelog (#7f589eb)
- add status badges (#60ff0ee)
- add release disclaimer (#dc2e4a0)
- update readme for how to run API tests locally (#09a3ca6)

### Feat

- **cors:** allow withCredentials to be sent to server (#bc321b4)
- **cors:** add support for CORS (#d57873f)

### Fix

- upgrade ws from 7.4.0 to 7.4.1 (#a386576)
- **CORS:** added support to multiple origins (#921db03)
- **deps:** missing atob dependency in prod (#9a066c9)
- **networkConfig:** removed delete and edit api's (#9b0a720)
- **networkConfigs:** added default network configurations (#ee15b9a)

### Refactor

- array-callback-return lint (#3912fbf)
- array-callback-return lint (#cef9e11)
- migrate from internal github (#518eec9)
- **lint:** fix remaining lint issues (#840a7c3)
- **lint:** eqeqeq rule (#e9ceba5)
- **lint:** misc rules (#925a7d8)
- **lint:** no var requires (#9eab829)
- **lint:** fix lint issues (#3bba146)
- **lint:** no var requires (#7d3c377)
- **lint:** [@typescript](https://github.com/typescript)/prefer-optional-chain (#e5edf70)
- **lint:** [@typescript](https://github.com/typescript)-eslint/no-extraneous-class (#cee8a8c)
- **lint:** "[@typescript](https://github.com/typescript)-eslint/explicit-function-return-type" (#842e1d2)
- **lint:** add eslint for typescript (#bcd1b24)
- **lint:** consistent-type-assertions (#ade87d7)

### Tests

- **api:** add automated api tests (#254815b)

<a name="v1.0.0"></a>

## v1.0.0 - 2020-11-20

### Ci

- automation for scanning and builds (#b73e176)

### Fix

- **docker:** build times in docker build taking too long (#bd9e390)
- **docker:** downgrade node image to 12 (#cffbabb)

### Refactor

- **docker:** optimize dockerfile (#ad2319d)

[Unreleased]: https://github.com/open-amt-cloud-toolkit/rps/compare/2.4.0...HEAD
[2.4.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.4.0...2.4.0
[v2.4.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.3.2...v2.4.0
[v2.3.2]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.3.1...v2.3.2
[v2.3.1]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.3.0...v2.3.1
[v2.3.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.2.0...v2.3.0
[v2.2.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.1.0...v2.2.0
[v2.1.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.0.1...v2.1.0
[v2.0.1]: https://github.com/open-amt-cloud-toolkit/rps/compare/v2.0.0...v2.0.1
[v2.0.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v1.5.0...v2.0.0
[v1.5.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v1.4.0...v1.5.0
[v1.4.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v1.3.0...v1.4.0
[v1.3.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v1.2.0...v1.3.0
[v1.2.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v1.1.0...v1.2.0
[v1.1.0]: https://github.com/open-amt-cloud-toolkit/rps/compare/v1.0.0...v1.1.0
