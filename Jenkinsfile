pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        skipDefaultCheckout(true)
    }

    environment {
        FRONTEND_REPO = 'ashenkavisha/cicd-frontend'
        BACKEND_REPO = 'ashenkavisha/cicd-backend'

        ORACLE_HOST = '137.23.41.24'
        ORACLE_USER = 'ubuntu'
        DEPLOY_DIR = '/home/ubuntu/cicd-app'
    }

    stages {

        stage('Checkout') {
            steps {
                checkout scm

                script {
                    env.IMAGE_TAG = sh(
                        script: 'git rev-parse HEAD',
                        returnStdout: true
                    ).trim()

                    env.FRONTEND_IMAGE = "${FRONTEND_REPO}:${IMAGE_TAG}"
                    env.BACKEND_IMAGE = "${BACKEND_REPO}:${IMAGE_TAG}"
                }
            }
        }

        stage('Install Dependencies') {
            steps {
                dir('cicd') {
                    sh 'npm ci'
                }

                dir('server') {
                    sh 'npm ci'
                }
            }
        }

        stage('Security Audit') {
            steps {
                dir('cicd') {
                    sh 'npm audit --audit-level=high'
                }

                dir('server') {
                    sh 'npm audit --audit-level=high'
                }
            }
        }

        stage('Lint and Build') {
            steps {
                dir('cicd') {
                    sh 'npm run lint'
                    sh 'VITE_API_URL=/api npm run build'
                }

                dir('server') {
                    sh 'node --check server.js'
                }
            }
        }

        stage('Automated Tests') {
    steps {
        dir('cicd') {
            sh 'npm run test:coverage'
        }
    }
}

        stage('SonarQube Analysis') {
            steps {
                script {
                    def scannerHome = tool 'SonarScanner'

                    withSonarQubeEnv(
                        installationName: 'SonarQube',
                        credentialsId: 'sonarqube-token'
                    ) {
                        sh "${scannerHome}/bin/sonar-scanner"
                    }
                }
            }
        }

        stage('Quality Gate') {
            steps {
                timeout(time: 10, unit: 'MINUTES') {
                    waitForQualityGate(
                        abortPipeline: true,
                        webhookSecretId: 'sonarqube-webhook-secret'
                    )
                }
            }
        }

        stage('Docker Build') {
            steps {
                sh '''
                    docker build \
                        --build-arg VITE_API_URL=/api \
                        -t "$FRONTEND_IMAGE" \
                        -f cicd/Dockerfile cicd

                    docker build \
                        -t "$BACKEND_IMAGE" \
                        -f server/Dockerfile server
                '''
            }
        }

        stage('Docker Hub Push') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-creds',
                        usernameVariable: 'DOCKER_USER',
                        passwordVariable: 'DOCKER_TOKEN'
                    )
                ]) {
                    sh '''
                        set +x

                        export DOCKER_CONFIG="$(mktemp -d)"
                        trap 'rm -rf "$DOCKER_CONFIG"' EXIT

                        printf '%s' "$DOCKER_TOKEN" |
                            docker login \
                            -u "$DOCKER_USER" \
                            --password-stdin

                        docker push "$FRONTEND_IMAGE"
                        docker push "$BACKEND_IMAGE"
                    '''
                }
            }
        }

        stage('Deploy to Oracle Cloud') {
            steps {
                sshagent(credentials: ['oracle-deploy-ssh']) {
                    sh '''
                        ssh -o BatchMode=yes \
                            -o StrictHostKeyChecking=yes \
                            "$ORACLE_USER@$ORACLE_HOST" \
                            "mkdir -p '$DEPLOY_DIR/server'"

                        scp -o BatchMode=yes \
                            -o StrictHostKeyChecking=yes \
                            compose.prod.yaml \
                            "$ORACLE_USER@$ORACLE_HOST:$DEPLOY_DIR/"

                        scp -o BatchMode=yes \
                            -o StrictHostKeyChecking=yes \
                            server/init.sql \
                            "$ORACLE_USER@$ORACLE_HOST:$DEPLOY_DIR/server/"

                        ssh -o BatchMode=yes \
                            -o StrictHostKeyChecking=yes \
                            "$ORACLE_USER@$ORACLE_HOST" "
                                set -e

                                cd '$DEPLOY_DIR'

                                test -f .env

                                printf '\\nFRONTEND_IMAGE=%s\\nBACKEND_IMAGE=%s\\n' \
                                    '$FRONTEND_IMAGE' \
                                    '$BACKEND_IMAGE' > .images.env

                                sudo -n docker compose \
                                    --env-file .env \
                                    --env-file .images.env \
                                    -f compose.prod.yaml \
                                    pull frontend backend

                                sudo -n docker compose \
                                    --env-file .env \
                                    --env-file .images.env \
                                    -f compose.prod.yaml \
                                    up -d --no-deps backend frontend
                            "
                    '''
                }
            }
        }

        stage('Health Check') {
            steps {
                sshagent(credentials: ['oracle-deploy-ssh']) {
                    sh '''
                        ssh -o BatchMode=yes \
                            -o StrictHostKeyChecking=yes \
                            "$ORACLE_USER@$ORACLE_HOST" '
                                curl --fail --silent --show-error \
                                    --retry 10 \
                                    --retry-delay 3 \
                                    --retry-all-errors \
                                    --max-time 10 \
                                    https://pipelinelab.duckdns.org/api/health
                            '
                    '''
                }
            }
        }
    }

    post {
        success {
            echo 'CI/CD Pipeline completed successfully!'
            echo "Application: https://pipelinelab.duckdns.org"
            echo "Deployed version: ${IMAGE_TAG}"
        }

        failure {
            echo 'Pipeline failed. Check the console output.'
        }

        always {
            echo 'Pipeline execution finished.'
        }
    }
}