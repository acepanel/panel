package request

type ToolboxSSHPort struct {
	Port uint `form:"port" json:"port" validate:"required && min:1 && max:65535"`
}

type ToolboxSSHPasswordAuth struct {
	Enabled bool `form:"enabled" json:"enabled"`
}

type ToolboxSSHPubKeyAuth struct {
	Enabled bool `form:"enabled" json:"enabled"`
}

type ToolboxSSHRootLogin struct {
	Mode string `form:"mode" json:"mode" validate:"required && in:yes,no,prohibit-password,forced-commands-only"`
}

type ToolboxSSHRootPassword struct {
	Password string `form:"password" json:"password" validate:"required && password"`
}

type ToolboxSSHRootKey struct {
	KeyType string `query:"key_type" json:"key_type" validate:"required && in:ecdsa,ed25519,rsa,mldsa44-ed25519,mldsa87-p384"`
}

type ToolboxSSHGenerateRootKey struct {
	ToolboxSSHRootKey
	Overwrite bool `json:"overwrite"`
}
