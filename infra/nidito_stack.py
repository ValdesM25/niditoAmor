from pathlib import Path

from aws_cdk import CfnOutput, Duration, RemovalPolicy, Stack
from aws_cdk import aws_apigatewayv2 as apigwv2
from aws_cdk import aws_apigatewayv2_authorizers as authorizers
from aws_cdk import aws_apigatewayv2_integrations as integrations
from aws_cdk import aws_cognito as cognito
from aws_cdk import aws_dynamodb as dynamodb
from aws_cdk import aws_lambda as _lambda
from constructs import Construct

DIRECTORIO_INFRA = Path(__file__).parent
DIRECTORIO_BACKEND = DIRECTORIO_INFRA.parent / "backend" / "src"

# Dominios permitidos por CORS: producción (Vercel) + servidor local de desarrollo.
ORIGENES_PERMITIDOS = ["https://nidito.mauvaldes.dev", "http://localhost:5173"]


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
        ]
        for metodo, ruta in rutas:
            api.add_routes(path=ruta, methods=[metodo], integration=integracion, authorizer=autorizador)

        CfnOutput(self, "ApiUrl", value=api.api_endpoint)
        CfnOutput(self, "UserPoolId", value=user_pool.user_pool_id)
        CfnOutput(self, "UserPoolClientId", value=user_pool_client.user_pool_client_id)
        CfnOutput(self, "TablaNombre", value=tabla.table_name)
