# n8n-nodes-looptake

[n8n](https://n8n.io) community nodes for [Looptake](https://looptake.com), the open-source AI video studio with every Higgsfield feature. Make clips, images, speech, music and whole videos in a workflow, on your own server or on Looptake Cloud.

- **Looptake** makes the files and gives them to the next node. An AI agent can use it as a tool.
- **Looptake Trigger** starts a workflow when a file or a post is ready.

The nodes have no dependencies. They send requests to your Looptake only, and to the storage address that it gives for uploads and downloads.

![A finished n8n run: a form takes a photo and an idea, Looptake makes the clip and adds the captions](https://raw.githubusercontent.com/looptake/n8n-nodes-looptake/main/assets/workflow.png)

## Install

In n8n, open **Settings > Community nodes > Install** and enter `n8n-nodes-looptake`. n8n 3 installs it only with `N8N_UNVERIFIED_PACKAGES_ENABLED=true` until n8n has verified the package. The [n8n guide](https://docs.n8n.io/integrations/community-nodes/installation/) has more ways.

Tested with n8n 1.123, 2.50 and 3.7.

## Set up

1. Get a Looptake. [Run it on your own server](https://looptake.com/developers/docs/self-host) with Docker, free and with no limits, or use [Looptake Cloud](https://looptake.com/pricing), the hosted version. Its Free plan has API keys too.
2. In Looptake, open **Settings > Developers** and create an API key with `generations:read`, `generations:write` and `assets:write`. The trigger also needs `webhooks:write`.
3. In n8n, make a **Looptake API** credential with the key. For your own server, set the API URL to its address and `/api/v1`, such as `https://studio.example.com/api/v1`.

## Looptake node

| Resource | Operation | Result |
| --- | --- | --- |
| Video | Generate | A clip from a prompt, with a first frame, a last frame or reference pictures if you want |
| Video | Add Captions | Your clip with captions timed to each word, in ten styles |
| Image | Generate | One to eight images from a prompt, also with reference pictures |
| Audio | Generate Speech | A recording of your text |
| Audio | Generate Music | A track from a description |
| Production | Create | A whole video from one idea: script, cast, storyboard, shots, sound, edit and render |
| Production | Get, Approve Stage | The production and its video, or the next stage |
| App | Run, Get Many | The result of a one-click app or an effect |
| Run | Get | The files of a run that you started before |
| File | Upload | A file in the asset library, with its URL |

**Model** lists the models that your Looptake runs. A server with local models lists those too.

A picture, a clip or a recording goes in as a public URL or as the name of a binary field, such as `data`. The node uploads a binary field to your asset library first.

The node waits until the files are ready, up to 20 minutes, and puts each one in the binary field `data`. Turn off **Wait for the Result** to get the ID at once, and use the trigger or **Run: Get** later. When n8n tries an item again in the same execution, Looptake returns the first job and does not charge twice.

A production runs through all stages by itself. In **Stop for Approval**, choose the stages that wait for a person, for example the script. The node then returns with `waitsFor`, and **Approve Stage** goes on.

## Looptake Trigger node

Choose the events and activate the workflow. The node makes its own webhook in Looptake and removes it when you deactivate the workflow. n8n must have a public https address.

| Event | Starts when |
| --- | --- |
| File Ready | an image, a clip or a recording is ready |
| Video Rendered | a video of a format, such as a slideshow or a talking head, is ready |
| Post Published, Post Failed | a post reached an account, or none |
| Credits Used | the team used 80% or 100% of its credits |

The node checks the signature of each delivery and starts a workflow once for each event.

## Example: a captioned clip from a photo

[`templates/captioned-clip-from-a-photo.json`](templates/captioned-clip-from-a-photo.json) has a form for a photo and a line of text. Import it with **Import from File**.

1. **On form submission**: a photo and what should happen in the clip
2. **Looptake**, Video: Generate, with the photo as **First Frame**
3. **Looptake**, Video: Add Captions, when someone speaks in the clip
4. Any node that takes a file: Google Drive, Slack or Telegram

## Limits

- The number of jobs at once, and the credits of each job, are those of your plan. Your own server has no limits.
- A cloud model fetches its pictures by URL, so your own server needs [storage that the internet can reach](https://looptake.com/developers/docs/self-host#storage).
- Uploads take PNG, JPEG and WebP up to 20 MB, MP4, MOV and WebM up to 500 MB, and MP3, WAV and M4A up to 50 MB.

## Help

Open an [issue](https://github.com/looptake/n8n-nodes-looptake/issues) or write to support@looptake.com. The [API docs](https://looptake.com/developers) describe each field.

## Star History

<a href="https://gitdebt.com/looptake/n8n-nodes-looptake?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/looptake/n8n-nodes-looptake/chart.svg?theme=dark&animate=1" />
    <img alt="Cumulative GitHub stars for looptake/n8n-nodes-looptake over time" src="https://api.gitdebt.com/api/repos/looptake/n8n-nodes-looptake/chart.svg?theme=light&animate=1" />
  </picture>
</a>

## Contributors

<a href="https://gitdebt.com/looptake/n8n-nodes-looptake?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/looptake/n8n-nodes-looptake/stats/contributors.svg?theme=dark&animate=1" />
    <img alt="Everyone who has landed commits in looptake/n8n-nodes-looptake, ranked by commit count" src="https://api.gitdebt.com/api/repos/looptake/n8n-nodes-looptake/stats/contributors.svg?theme=light&animate=1" />
  </picture>
</a>

## License

[MIT](LICENSE)
