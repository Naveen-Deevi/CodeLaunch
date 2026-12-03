# CodeLaunch Code Execution Sandbox
# Provides a locked-down environment for running user-submitted Java and Python code.
# No network, no root, resource-limited via docker run flags.

FROM ubuntu:22.04

# Install Java 21 + Python 3.11 in one layer, then clean up
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        openjdk-21-jdk-headless \
        python3.11 \
        python3.11-venv \
        gcc \
        libc6-dev \
        ca-certificates && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Make python3 resolve to python3.11
RUN update-alternatives --install /usr/bin/python3 python3 /usr/bin/python3.11 1

# Create a non-root sandbox user
RUN useradd -m -u 1001 -s /bin/sh sandbox

# Working directory the host mounts code into
WORKDIR /sandbox

USER sandbox

CMD ["sh"]
