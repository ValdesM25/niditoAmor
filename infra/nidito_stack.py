from pathlib import Path

from aws_cdk import CfnOutput, CfnParameter, Duration, RemovalPolicy, Stack
from aws_cdk import aws_apigatewayv2 as apigwv2
from aws_cdk import aws_apigatewayv2_authorizers as authorizers
from aws_cdk import aws_apigatewayv2_integrations as integrations
from aws_cdk import aws_cognito as cognito
from aws_cdk import aws_dynamodb as dynamodb
from aws_cdk import aws_events as events
from aws_cdk import aws_events_targets as targets
from aws_cdk import aws_iam as iam
from aws_cdk import aws_lambda as _lambda
from aws_cdk import aws_s3 as s3
from constructs import Construct

DIRECTORIO_INFRA = Path(__file__).parent
DIRECTORIO_BACKEND = DIRECTORIO_INFRA.parent / "backend" / "src"
DIRECTORIO_AVISOS = DIRECTORIO_INFRA.parent / "backend" / "avisos"

# Donde se guardan las llaves con las que se firman los avisos. Se crean solas
# la primera vez que alguien los activa.
PARAMETRO_LLAVES_AVISOS = "/nidito-amor/llaves-avisos"

# Dominios permitidos por CORS: producción (Vercel) + servidor local de desarrollo.
ORIGENES_PERMITIDOS = ["https://nidito.mauvaldes.dev", "http://localhost:5173"]

# Repo de GitHub autorizado a deployar vía OIDC — solo desde la rama main.
REPO_GITHUB = "ValdesM25/niditoAmor"

# Qualifier por defecto que usa `cdk bootstrap` para nombrar sus roles.
CDK_QUALIFIER = "hnb659fds"


class NiditoStack(Stack):
    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # ---------- DynamoDB: single-table, ver access patterns en infra/README.md ----------
        # RemovalPolicy.RETAIN: es historial financiero real de la pareja — un
        # `cdk destroy` accidental no debe borrar la tabla. Hay que borrarla a
        # mano si de verdad se quiere tirar el ambiente.
        tabla = dynamodb.Table(
            self,
            "TablaNidito",
            table_name="nidito-amor",
            partition_key=dynamodb.Attribute(name="pk", type=dynamodb.AttributeType.STRING),
            sort_key=dynamodb.Attribute(name="sk", type=dynamodb.AttributeType.STRING),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            removal_policy=RemovalPolicy.RETAIN,
        )

        # ---------- Cognito: dos usuarios (Mau y Daya), sin registro público ----------
        user_pool = cognito.UserPool(
            self,
            "UserPoolNidito",
            user_pool_name="nidito-amor-usuarios",
            self_sign_up_enabled=False,
            sign_in_aliases=cognito.SignInAliases(username=True, email=False),
            sign_in_case_sensitive=False,  # que "daya"/"Daya"/"DAYA" funcionen igual al loguearse
            account_recovery=cognito.AccountRecovery.NONE,  # solo Mau resetea vía AWS CLI, ver infra/README.md
            removal_policy=RemovalPolicy.RETAIN,
        )

        user_pool_client = user_pool.add_client(
            "ClientNidito",
            auth_flows=cognito.AuthFlow(user_password=True, user_srp=True),
            generate_secret=False,  # cliente público (SPA en el navegador): sin secret
            access_token_validity=Duration.hours(1),
            id_token_validity=Duration.hours(1),
            refresh_token_validity=Duration.days(90),  # para que Daya no tenga que loguearse cada semana
            prevent_user_existence_errors=True,
        )

        # ---------- S3: fotos de tickets, cajitas y deseos ----------
        # Privado por completo: las fotos entran y salen solo por la API.
        bucket_fotos = s3.Bucket(
            self,
            "BucketFotos",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            encryption=s3.BucketEncryption.S3_MANAGED,
            enforce_ssl=True,
            removal_policy=RemovalPolicy.RETAIN,
        )

        # ---------- Lambda de avisos: la única en Node, ver backend/avisos ----------
        funcion_avisos = _lambda.Function(
            self,
            "FuncionAvisos",
            runtime=_lambda.Runtime.NODEJS_22_X,
            handler="index.manejar",
            code=_lambda.Code.from_asset(str(DIRECTORIO_AVISOS), exclude=["*.test.mjs"]),
            timeout=Duration.seconds(20),
            memory_size=256,
            environment={
                "TABLA_NOMBRE": tabla.table_name,
                "PARAMETRO_LLAVES": PARAMETRO_LLAVES_AVISOS,
                "CONTACTO": ORIGENES_PERMITIDOS[0],
            },
        )
        tabla.grant(funcion_avisos, "dynamodb:DeleteItem")
        funcion_avisos.add_to_role_policy(
            iam.PolicyStatement(
                actions=["ssm:GetParameter", "ssm:PutParameter"],
                resources=[
                    self.format_arn(service="ssm", resource="parameter", resource_name=PARAMETRO_LLAVES_AVISOS[1:])
                ],
            )
        )

        # ---------- Lambda: un solo handler con router interno (ver backend/src/handler.py) ----------
        funcion_api = _lambda.Function(
            self,
            "FuncionApi",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="handler.manejar",
            code=_lambda.Code.from_asset(str(DIRECTORIO_BACKEND)),
            timeout=Duration.seconds(20),  # leer un ticket tarda unos segundos
            memory_size=256,
            environment={
                "TABLA_NOMBRE": tabla.table_name,
                "BUCKET_FOTOS": bucket_fotos.bucket_name,
                "FUNCION_AVISOS": funcion_avisos.function_name,
            },
        )
        tabla.grant_read_write_data(funcion_api)
        bucket_fotos.grant_read_write(funcion_api)
        funcion_avisos.grant_invoke(funcion_api)
        # Textract no maneja permisos por recurso: solo acepta "*".
        funcion_api.add_to_role_policy(iam.PolicyStatement(actions=["textract:AnalyzeExpense"], resources=["*"]))

        # Cada día a las 9:00 am del centro de México (UTC-6 todo el año).
        events.Rule(
            self,
            "TareaDiaria",
            schedule=events.Schedule.cron(minute="0", hour="15"),
            targets=[
                targets.LambdaFunction(
                    funcion_api, event=events.RuleTargetInput.from_object({"tarea": "diaria"}), retry_attempts=0
                )
            ],
        )

        # ---------- API Gateway HTTP API con autorizador JWT de Cognito ----------
        autorizador = authorizers.HttpJwtAuthorizer(
            "AutorizadorNidito",
            jwt_issuer=f"https://cognito-idp.{self.region}.amazonaws.com/{user_pool.user_pool_id}",
            jwt_audience=[user_pool_client.user_pool_client_id],
        )

        api = apigwv2.HttpApi(
            self,
            "ApiNidito",
            cors_preflight=apigwv2.CorsPreflightOptions(
                allow_origins=ORIGENES_PERMITIDOS,
                allow_methods=[apigwv2.CorsHttpMethod.ANY],
                allow_headers=["*"],
            ),
        )

        integracion = integrations.HttpLambdaIntegration("IntegracionApi", funcion_api)

        rutas = [
            (apigwv2.HttpMethod.POST, "/movimientos"),
            (apigwv2.HttpMethod.GET, "/movimientos"),
            (apigwv2.HttpMethod.DELETE, "/movimientos/{id}"),
            (apigwv2.HttpMethod.PUT, "/movimientos/{id}/reaccion"),
            (apigwv2.HttpMethod.POST, "/congelados"),
            (apigwv2.HttpMethod.DELETE, "/congelados/{id}"),
            (apigwv2.HttpMethod.GET, "/congelados"),
            (apigwv2.HttpMethod.GET, "/resumen"),
            (apigwv2.HttpMethod.GET, "/config"),
            (apigwv2.HttpMethod.PUT, "/config"),
            (apigwv2.HttpMethod.GET, "/export.csv"),
            (apigwv2.HttpMethod.POST, "/servicios"),
            (apigwv2.HttpMethod.GET, "/servicios"),
            (apigwv2.HttpMethod.DELETE, "/servicios/{id}"),
            (apigwv2.HttpMethod.POST, "/articulos"),
            (apigwv2.HttpMethod.GET, "/articulos"),
            (apigwv2.HttpMethod.DELETE, "/articulos/{id}"),
            (apigwv2.HttpMethod.GET, "/compras"),
            (apigwv2.HttpMethod.GET, "/sesion-compra"),
            (apigwv2.HttpMethod.PUT, "/sesion-compra/items/{articuloId}"),
            (apigwv2.HttpMethod.POST, "/sesion-compra/terminar"),
            (apigwv2.HttpMethod.POST, "/deseos"),
            (apigwv2.HttpMethod.GET, "/deseos"),
            (apigwv2.HttpMethod.DELETE, "/deseos/{id}"),
            (apigwv2.HttpMethod.PUT, "/fotos/{id}"),
            (apigwv2.HttpMethod.GET, "/fotos/{id}"),
            (apigwv2.HttpMethod.POST, "/tickets/leer"),
            (apigwv2.HttpMethod.GET, "/avisos/llave"),
            (apigwv2.HttpMethod.POST, "/avisos/suscripcion"),
            (apigwv2.HttpMethod.DELETE, "/avisos/suscripcion"),
        ]
        for metodo, ruta in rutas:
            api.add_routes(path=ruta, methods=[metodo], integration=integracion, authorizer=autorizador)

        # ---------- Resumen semanal para Remo (ver backend/src/resumen_semanal.py) ----------
        # El token se pone una vez como parámetro del stack (ver infra/README.md)
        # y los deploys siguientes lo conservan. NoEcho: CloudFormation no lo
        # muestra. Vacío, el endpoint rechaza todo.
        token_resumen = CfnParameter(
            self,
            "TokenResumenSemanal",
            type="String",
            no_echo=True,
            default="",
            allowed_pattern="^([0-9a-f]{64})?$",
            constraint_description="Debe ser la salida de: openssl rand -hex 32",
            description="Token con el que Remo consulta GET /resumen-semanal",
        )
        funcion_resumen = _lambda.Function(
            self,
            "FuncionResumenSemanal",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="resumen_semanal.manejar",
            code=_lambda.Code.from_asset(str(DIRECTORIO_BACKEND)),
            timeout=Duration.seconds(10),
            memory_size=256,
            environment={
                "TABLA_NOMBRE": tabla.table_name,
                "TOKEN_RESUMEN_SEMANAL": token_resumen.value_as_string,
            },
        )
        # Solo lo que usa: ni escribir, ni recorrer la tabla completa.
        tabla.grant(funcion_resumen, "dynamodb:GetItem", "dynamodb:Query")

        # Sin autorizador de Cognito: el token lo revisa la propia Lambda.
        [ruta_resumen] = api.add_routes(
            path="/resumen-semanal",
            methods=[apigwv2.HttpMethod.GET],
            integration=integrations.HttpLambdaIntegration("IntegracionResumenSemanal", funcion_resumen),
        )
        # 5 peticiones por minuto, solo en esta ruta. La ruta tiene que existir
        # antes de que el stage le pueda poner límites.
        stage = api.default_stage.node.default_child
        stage.route_settings = {
            "GET /resumen-semanal": {"ThrottlingBurstLimit": 5, "ThrottlingRateLimit": 0.083}
        }
        stage.node.add_dependency(ruta_resumen)

        CfnOutput(self, "ApiUrl", value=api.api_endpoint)
        CfnOutput(self, "UserPoolId", value=user_pool.user_pool_id)
        CfnOutput(self, "UserPoolClientId", value=user_pool_client.user_pool_client_id)
        CfnOutput(self, "TablaNombre", value=tabla.table_name)

        # ---------- OIDC para GitHub Actions: deploy sin access keys guardadas ----------
        # Un solo provider de GitHub por cuenta de AWS. Si `cdk deploy` falla
        # aquí porque ya existe uno (creado por otro stack/proyecto), avísame
        # y lo importamos por ARN en vez de crearlo de nuevo.
        proveedor_github = iam.OpenIdConnectProvider(
            self,
            "ProveedorGitHubActions",
            url="https://token.actions.githubusercontent.com",
            client_ids=["sts.amazonaws.com"],
        )

        rol_github_actions = iam.Role(
            self,
            "RolDeployGitHubActions",
            role_name="nidito-amor-github-actions-deploy",
            assumed_by=iam.WebIdentityPrincipal(
                proveedor_github.open_id_connect_provider_arn,
                conditions={
                    "StringEquals": {"token.actions.githubusercontent.com:aud": "sts.amazonaws.com"},
                    # GitHub agrega los IDs numéricos inmutables de owner/repo al
                    # claim "sub" (ej. "ValdesM25@79029357/niditoAmor@1307052422"),
                    # así que hace falta el comodín después de cada nombre.
                    "StringLike": {
                        "token.actions.githubusercontent.com:sub": f"repo:{REPO_GITHUB.split('/')[0]}*/{REPO_GITHUB.split('/')[1]}*:ref:refs/heads/main"
                    },
                },
            ),
            description="Asumido por GitHub Actions (rama main) para correr `cdk deploy` del backend.",
        )

        # Los roles que crea `cdk bootstrap` son los que de verdad hacen el
        # deploy (CloudFormation, S3 de assets, etc). GitHub Actions solo
        # necesita permiso para asumirlos, no permisos directos sobre los
        # recursos — así el rol de GitHub queda mínimo.
        roles_bootstrap_cdk = [
            f"arn:aws:iam::{self.account}:role/cdk-{CDK_QUALIFIER}-deploy-role-{self.account}-{self.region}",
            f"arn:aws:iam::{self.account}:role/cdk-{CDK_QUALIFIER}-file-publishing-role-{self.account}-{self.region}",
            f"arn:aws:iam::{self.account}:role/cdk-{CDK_QUALIFIER}-image-publishing-role-{self.account}-{self.region}",
            f"arn:aws:iam::{self.account}:role/cdk-{CDK_QUALIFIER}-lookup-role-{self.account}-{self.region}",
        ]
        rol_github_actions.add_to_policy(
            iam.PolicyStatement(actions=["sts:AssumeRole"], resources=roles_bootstrap_cdk)
        )

        CfnOutput(self, "RolGitHubActionsArn", value=rol_github_actions.role_arn)
