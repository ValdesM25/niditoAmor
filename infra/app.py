#!/usr/bin/env python3
import aws_cdk as cdk

from nidito_stack import NiditoStack

app = cdk.App()
NiditoStack(app, "NiditoAmorStack")
app.synth()
