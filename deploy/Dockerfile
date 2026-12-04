# brain.md fork 构建镜像:bun 多阶段 → 单二进制 slim 运行时
# 构建阶段复刻 release.yml:web bundle → gen-web-assets → bun build --compile
# (gen-web-assets 把 web/dist 打进 assets.ts,--compile 才能把前端嵌进二进制)
FROM oven/bun:1 AS build
WORKDIR /src
COPY package.json bun.lock tsconfig.base.json biome.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN bun install --frozen-lockfile
COPY . .
# release.yml 形:web build 须在 web/ 内跑(scripts 引用 ../scripts 相对路径),
# web/node_modules 由 install 已铺;vite 二进制经 bunx 找得到
RUN cd web && bun run build
RUN bun scripts/gen-web-assets.ts
RUN bun build --compile --minify --sourcemap=none --outfile=brainmd server/src/index.ts

FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd -u 10001 brain
COPY --from=build /src/brainmd /usr/local/bin/brainmd
RUN chmod +x /usr/local/bin/brainmd
USER brain
VOLUME /var/opt/brain
EXPOSE 3000
ENTRYPOINT ["brainmd", "--vault-dir", "/var/opt/brain"]
