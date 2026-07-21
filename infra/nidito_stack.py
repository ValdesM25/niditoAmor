from pathlib import Path

from aws_cdk import CfnOutput, Duration, RemovalPolicy, Stack
from aws_cdk import aws_apigatewayv2 as apigwv2
from aws_cdk import aws_apigatewayv2_authorizers as authorizers
from aws_cdk import aws_apigatewayv2_integrations as integrations
from aws_cdk import aws_cognito as cognito
from aws_cdk import aws_dynamodb as dynamodb
from aws_cdk import aws_iam as iam
from aws_cdk import aws_lambda as _lambda
from constructs import Construct

DIRECTORIO_INFRA = Path(__file__).parent
DIRECTORIO_BACKEND = DIRECTORIO_INFRA.parent / "backend" / "src"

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

        # ---------- Lambda: un solo handler con router interno (ver backend/src/handler.py) ----------
        funcion_api = _lambda.Function(
            self,
            "FuncionApi",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="handler.manejar",
            code=_lambda.Code.from_asset(str(DIRECTORIO_BACKEND)),
            timeout=Duration.seconds(10),
            memory_size=256,
            environment={"TABLA_NOMBRE": tabla.table_name},
        )
        tabla.grant_read_write_data(funcion_api)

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
            (apigwv2.HttpMethod.POST, "/congelados"),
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
        ]
        for metodo, ruta in rutas:
            api.add_routes(path=ruta, methods=[metodo], integration=integracion, authorizer=autorizador)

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
