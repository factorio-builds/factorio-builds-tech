# syntax=docker/dockerfile:1.7

# Builds upstream demodude4u/Factorio-FBSR master into an image that runs the
# Web API on port 8080. Replaces the old fbsr-wrapper Spring Boot shim — the
# upstream renderer now ships its own HTTP server with the same JSON contract,
# so a wrapper service is no longer needed.

#######################################################################
# Build stage — clone upstream + warm the local Maven repo
#######################################################################
FROM maven:3.10.2-eclipse-temurin-27 AS build

# Pin the three upstream repos to specific commits. Bump these deliberately,
# never blindly: an upstream change to the WebAPIService request shape would
# silently break FbsrClient.cs on the backend.
ARG FBSR_REF=2f0c698a9b92d02192e9e54c0c66c2ae59fcddad
ARG FDW_REF=1abd6e6bf59ea1b15817e482024c74d9ebbe8167
ARG DCBA_REF=49f10ce1380d3e08a38b7c78828c738915f00769

WORKDIR /src

RUN set -eu; \
    checkout() { \
        git init -q "$1"; \
        git -C "$1" fetch -q --depth 1 "https://github.com/demodude4u/$1.git" "$2"; \
        git -C "$1" checkout -q FETCH_HEAD; \
    }; \
    checkout Discord-Core-Bot-Apple "${DCBA_REF}"; \
    checkout Java-Factorio-Data-Wrapper "${FDW_REF}"; \
    checkout Factorio-FBSR "${FBSR_REF}"

# Factorio 2.1 support that isn't merged upstream yet, see README.md
COPY patches /src/patches
RUN git -C Factorio-FBSR apply --verbose /src/patches/*.patch

# Maven Central rate limits CI runners now and then. Maven's default of 3 retries
# gives up after 30 seconds, 8 retries last 3 minutes.
ENV MAVEN_ARGS="-Daether.connector.http.retryHandler.count=8"

# Build order: DCBA → FDW → FBSR (FBSR depends on the other two as SNAPSHOTs).
RUN --mount=type=cache,target=/root/.m2 \
    mvn -q -B -DskipTests install -f Discord-Core-Bot-Apple/DiscordCoreBotApple/pom.xml \
 && mvn -q -B -DskipTests install -f Java-Factorio-Data-Wrapper/FactorioDataWrapper/pom.xml \
 && mvn -q -B -DskipTests package dependency:copy-dependencies \
        -DincludeScope=runtime -DoutputDirectory=/fbsr/lib \
        -f Factorio-FBSR/FactorioBlueprintStringRenderer/pom.xml \
 && cp -r Factorio-FBSR/FactorioBlueprintStringRenderer/target/classes /fbsr/classes

#######################################################################
# Runtime stage
#######################################################################
FROM eclipse-temurin:21-jre

# fontconfig: FBSR renders text labels via java.awt → needs a fontconfig setup.
RUN apt-get update \
 && apt-get install -y --no-install-recommends fontconfig fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*

# /fbsr     — compiled classes and their dependencies. They have to be on the
#             system class path (not `mvn exec:java`), otherwise ImageIO only
#             finds the WebP plugin if it's first used by the main thread.
# /data     — runtime working directory: config.json, profiles/, build/, assets/
#             Mount a named volume here so first-run asset build is reused.
# JAVA_TOOL_OPTIONS — an idle renderer gives its memory back. SoftRefLRUPolicy
#             drops the sprite atlases 10 to 15 minutes after their last use, and
#             G1PeriodicGCInterval lets that happen when nothing is rendered.
ENV FBSR_HOME=/fbsr \
    FBSR_DATA=/data \
    JAVA_TOOL_OPTIONS="-Xmx4g -XX:+UseG1GC -XX:SoftRefLRUPolicyMSPerMB=200 -XX:G1PeriodicGCInterval=60000"

COPY --from=build /fbsr ${FBSR_HOME}

WORKDIR ${FBSR_DATA}

COPY --chmod=755 entrypoint.sh /usr/local/bin/entrypoint.sh

# Fails the build if the class path is incomplete. The CLI needs a config file.
RUN echo '{"factorio":{},"modportal":{}}' > config.json \
 && java -cp "${FBSR_HOME}/classes:${FBSR_HOME}/lib/*" com.demod.fbsr.FBSRMain help > /dev/null \
 && rm config.json

EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
