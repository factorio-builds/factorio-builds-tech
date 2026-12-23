# syntax=docker/dockerfile:1.7

# Builds upstream demodude4u/Factorio-FBSR master into an image that runs the
# Web API on port 8080. Replaces the old fbsr-wrapper Spring Boot shim — the
# upstream renderer now ships its own HTTP server with the same JSON contract,
# so a wrapper service is no longer needed.

#######################################################################
# Build stage — clone upstream + warm the local Maven repo
#######################################################################
FROM maven:3.9-eclipse-temurin-21 AS build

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

# Build order: DCBA → FDW → FBSR (FBSR depends on the other two as SNAPSHOTs).
RUN --mount=type=cache,target=/root/.m2 \
    mvn -q -B -DskipTests install -f Discord-Core-Bot-Apple/DiscordCoreBotApple/pom.xml \
 && mvn -q -B -DskipTests install -f Java-Factorio-Data-Wrapper/FactorioDataWrapper/pom.xml \
 && mvn -q -B -DskipTests install -f Factorio-FBSR/FactorioBlueprintStringRenderer/pom.xml

# Warm the local Maven cache for offline runtime use. `dependency:go-offline`
# alone misses some transitive plugin deps, so we also run an actual
# `exec:java help` — that exercises the exact codepath the runtime entrypoint
# takes, so any missing artifact fails the build instead of first `docker run`.
# Then copy ~/.m2 out of the buildkit cache mount so the runtime stage can
# pick it up.
RUN --mount=type=cache,target=/root/.m2 \
    echo '{}' > /src/config.json \
 && mvn -q -B -f Factorio-FBSR/FactorioBlueprintStringRenderer/pom.xml \
        dependency:go-offline \
 && mvn -q -B -f Factorio-FBSR/FactorioBlueprintStringRenderer/pom.xml \
        exec:java -Dexec.args="help" \
 && rm /src/config.json \
 && cp -r /root/.m2 /m2

#######################################################################
# Runtime stage
#######################################################################
FROM maven:3.9-eclipse-temurin-21

# fontconfig: FBSR renders text labels via java.awt → needs a fontconfig setup.
RUN apt-get update \
 && apt-get install -y --no-install-recommends fontconfig fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*

# /fbsr     — source tree (pom + src) we drive with `mvn exec:java`
# /data     — runtime working directory: config.json, profiles/, build/, assets/
#             Mount a named volume here so first-run asset build is reused.
ENV FBSR_HOME=/fbsr \
    FBSR_DATA=/data \
    JAVA_TOOL_OPTIONS="-Xmx4g"

COPY --from=build /src/Factorio-FBSR/FactorioBlueprintStringRenderer ${FBSR_HOME}
COPY --from=build /m2 /root/.m2

WORKDIR ${FBSR_DATA}

COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
