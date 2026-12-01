# Third-party notices

AgentKit is licensed under [MIT](LICENSE). Its npm runtime dependencies are `yaml` (2.9.1, ISC) and `acorn` (8.15.0, MIT). Acorn retains its own MIT notice (Copyright (C) 2012–2022 by various contributors; see its distributed LICENSE and AUTHORS files). Both dependencies are installed separately by npm and retain their license notices.

## yaml — ISC

Copyright Eemeli Aro <eemeli@gmail.com>

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.

## Qualification tools

The CPU qualification workflow uses [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) and [Qwen2.5-1.5B-Instruct-GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) (Apache-2.0). These are downloaded separately for testing and are not distributed in the AgentKit npm package.

## Generated PostgreSQL applications

The optional application template installs `pg` (8.16.3, MIT) and its transitive dependencies into the generated project. These packages are not bundled in the AgentKit npm tarball; their respective license notices are distributed by npm. Preserve those notices when distributing an application. PostgreSQL is used separately during qualification.
