# Contributing

For a large change, open an [issue](https://github.com/looptake/n8n-nodes-looptake/issues) first. A bug in Looptake itself belongs in the [Looptake repository](https://github.com/looptake/looptake/issues).

Run the checks before you open a pull request:

```sh
npm ci
npx prettier --check credentials nodes test
npm run lint
npm test
npm run build
```

`sh test/run.sh latest` installs the build in a real n8n and calls a real Looptake. It needs Docker on Linux, a Looptake server and its key (see the head of the file), and it makes one small image and one short clip.

- The nodes have no run-time dependencies and read no files or environment variables. [n8n's rules for verified nodes](https://docs.n8n.io/connect/create-nodes/build-your-node/reference/verification-guidelines) ask for both.
- Tick the box for the [Contributor License Agreement](CONTRIBUTOR_LICENSE_AGREEMENT.md) in the pull request.

Report a vulnerability in private, with a [security advisory](https://github.com/looptake/n8n-nodes-looptake/security/advisories/new) or to security@looptake.com.
